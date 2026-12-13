<?php

declare(strict_types = 1);

namespace App\Service;

use App\DTO\Playback\CreatePlaybackSessionDTO;
use App\DTO\Playback\SavePlaybackProgressDTO;
use App\Entity\PlaybackSession;
use App\Entity\User;
use App\Exception\ApiException;
use Doctrine\DBAL\Connection;

final class PlaybackProgressService
{
    public function __construct(
        private readonly Connection $db,
        private readonly OutboxWriter $outbox,
        private readonly ?ContentVisibility $visibility = null,
    ){}

    public function createSession(
        User $user, 
        CreatePlaybackSessionDTO $playbackSessionDto, 
        bool $canViewUnpublished): array {
        return $this->db->transactional(function() use (
            $user,
            $playbackSessionDto,
            $canViewUnpublished,
        ): array {
            $video = $this->lockVideo(
                $playbackSessionDto->videoPublicId,
                $canViewUnpublished
            );

            $this->requireReady($video);

            // Crear la fila inicial no modifica un progreso existente.
            $this->lockProgress((int)$user->getId(), (int)$video['id']);

            $sessionPublicId = (new PlaybackSession())->getPublicId();
            $now = $this->now();

            $this->db->insert('playback_session', [
                'public_id'     => $sessionPublicId,
                'user_id'       => $user->getId(),
                'video_id'      => $video['id'],
                'device_id'     => $playbackSessionDto->deviceId,
                'last_sequence' => 0,
                'started_at'    => $now,
                'last_seen_at'  => $now,
                'ended_at'      => null,
            ]);

            return [
                'sessionPublicId' => $sessionPublicId,
                'sourcePublicId'  => $video['source_public_id'],
                'lastSequence'    => 0,
                'state'           => $this->state($user, $video),
            ];
        });
    }

    public function read(
        User $user,
        string $videoPublicId,
        bool $canViewUnpublished,
    ): array {
        return $this->db->transactional(function() use (
            $user,
            $videoPublicId,
            $canViewUnpublished,
        ): array {
            $video = $this->lockVideo(
                $videoPublicId,
                $canViewUnpublished
            );

            //Consultar progreso no exige que el video esté listo
            return $this->state($user, $video);
        });
    }

    public function save(
        User $user,
        string $sessionPublicId,
        SavePlaybackProgressDTO $playbackProgressDto,
        bool $canViewUnpublished,
    ): array {
        $sessionPublicId = strtolower($sessionPublicId);

        /**
         * Primera lectura para descubrir el video.
         * La propiedad de la sesión se vuelve a comprobar bajo bloqueo.
         */
        $videoPublicId = $this->db->fetchOne(
            'SELECT v.public_id
             FROM playback_session ps
             JOIN video v ON v.id = ps.video_id
             WHERE ps.public_id = ? AND
                ps.user_id = ?',
                [$sessionPublicId, $user->getId()]
        );

        if($videoPublicId === false){
            throw new ApiException(404, 'playback.session_not_found');
        }

        return $this->db->transactional(function() use (
            $user,
            $sessionPublicId,
            $videoPublicId,
            $playbackProgressDto,
            $canViewUnpublished,
        ): array {
            $video = $this->lockVideo($videoPublicId, $canViewUnpublished);

            $progress = $this->lockProgress(
                (int)$user->getId(),
                (int)$video['id']
            );

            $session = $this->db->fetchAssociative(
                'SELECT id, last_sequence, ended_at
                 FROM playback_session
                 WHERE public_id = ? AND
                       user_id = ? AND
                       video_id = ?
                 FOR UPDATE',
                 [
                    $sessionPublicId,
                    $user->getId(),
                    $video['id']
                 ]
            );

            if($session === false){
                throw new ApiException(404, 'playback.session_not_found');
            }

            $lastSequence = (int)$session['last_sequence'];

            /**
             * No escribir nada para una secuencia repetida o anterior.
             * También permite reenviar la última actualización de cierre.
             */
            if($playbackProgressDto->sequence <= $lastSequence){
                return [
                    'applied'         => false,
                    'reason'          => $playbackProgressDto->sequence === $lastSequence
                                         ? 'duplicate_sequence'
                                         : 'stale_sequence',
                    'sessionPublicId' => $sessionPublicId,
                    'lastSequence'    => $lastSequence,
                    'sessionEnded'    => $session['ended_at'] !== null,
                    'state'           => $this->state($user, $video),
                ];
            }

            if($session['ended_at'] !== null){
                throw new ApiException(409, 'playback.session_closed');
            }

            $this->requireReady($video);

            if ($playbackProgressDto->sourcePublicId !== $video['source_public_id']) {
                throw new ApiException(409, 'playback.source_changed');
            }

            $duration = $this->duration($video);

            if (
                $duration !== null
                && $playbackProgressDto->positionSeconds > $duration
            ) {
                throw new ApiException(
                    422,
                    'playback.position_exceeds_duration'
                );
            }

            $preferences = $this->preferencesForSave(
                $user,
                $video,
                $playbackProgressDto->preferences
            );

            $now = $this->now();

            $this->db->executeStatement(
                'UPDATE progress
                 SET progress_seconds = ?,
                     completed = ?,
                     revision = revision + 1,
                     last_session_id = ?,
                     updated_at = ?
                 WHERE id = ?',
                [
                    $playbackProgressDto->positionSeconds,
                    (int) $playbackProgressDto->completed,
                    $session['id'],
                    $now,
                    $progress['id'],
                ]
            );

            $this->db->executeStatement(
                'UPDATE playback_session
                 SET last_sequence = ?,
                     last_seen_at = ?,
                     ended_at = ?
                 WHERE id = ?',
                [
                    $playbackProgressDto->sequence,
                    $now,
                    $playbackProgressDto->endSession ? $now : null,
                    $session['id'],
                ]
            );

            $this->db->executeStatement(
                'INSERT INTO user_video_preference (
                    user_id,
                    video_id,
                    audio_track_id,
                    subtitle_track_id,
                    subtitles_enabled,
                    updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    audio_track_id = ?,
                    subtitle_track_id = ?,
                    subtitles_enabled = ?,
                    updated_at = ?',
                [
                    $user->getId(),
                    $video['id'],
                    $preferences['audioTrackId'],
                    $preferences['subtitleTrackId'],
                    (int) $preferences['subtitlesEnabled'],
                    $now,

                    $preferences['audioTrackId'],
                    $preferences['subtitleTrackId'],
                    (int) $preferences['subtitlesEnabled'],
                    $now,
                ]
            );

            $state = $this->state($user, $video);

            $this->outbox->enqueue(
                eventType: 'playback.progress_updated',
                destination: 'mercure',
                aggregateId: (string) $progress['id'],
                payload: [
                    'userId'          => (int) $user->getId(),
                    'progressId'      => (int) $progress['id'],
                    'sessionPublicId' => $sessionPublicId,
                    'sequence'        => $playbackProgressDto->sequence,
                    'sessionEnded'    => $playbackProgressDto->endSession,
                    'state'           => $state,
                ],
                topic: 'urn:user:'.$user->getId().':playback',
                deduplicationKey: 'progress:'
                    .$progress['id'].':'.$state['revision'],
            );

            return [
                'applied'         => true,
                'sessionPublicId' => $sessionPublicId,
                'lastSequence'    => $playbackProgressDto->sequence,
                'sessionEnded'    => $playbackProgressDto->endSession,
                'state'           => $state,
            ];
        });
    }

    private function lockVideo(
        string $publicId,
        bool $canViewUnpublished,
    ): array {
        $video = $this->db->fetchAssociative(
            'SELECT
                v.id,
                v.public_id,
                v.duration,
                v.current_source_id,
                se.is_published AS season_published,
                sr.is_published AS series_published, sr.age_rating,
                src.public_id AS source_public_id,
                src.video_id AS source_video_id,
                src.status AS source_status,
                src.playback_storage_key,
                src.duration_seconds
             FROM video v
             JOIN season se ON se.id = v.season_id
             JOIN series sr ON sr.id = se.series_id
             LEFT JOIN video_source src ON src.id = v.current_source_id
             WHERE v.public_id = ?
             FOR SHARE',
            [strtolower($publicId)]
        );

        if (
            $video === false
            || (
                !$canViewUnpublished
                && (
                    !(bool) $video['season_published']
                    || !(bool) $video['series_published']
                    || ((int) $video['age_rating'] === 18 && !($this->visibility?->allowsAdult() ?? false))
                )
            )
        ) {
            throw new ApiException(404, 'error.not_found');
        }

        return $video;
    }

    private function requireReady(array $video): void
    {
        if (
            $video['current_source_id'] === null
            || $video['source_public_id'] === null
            || (int) $video['source_video_id'] !== (int) $video['id']
            || $video['source_status'] !== 'ready'
            || trim($video['playback_storage_key'] ?? '') === ''
        ) {
            throw new ApiException(409, 'playback.not_ready');
        }
    }

    private function lockProgress(int $userId, int $videoId): array
    {
        /*
         * El índice único user_id + video_id resuelve también la carrera
         * entre dos dispositivos que empiezan por primera vez.
         */
        $this->db->executeStatement(
            'INSERT INTO progress (
                user_id,
                video_id,
                progress_seconds,
                completed,
                revision,
                created_at,
                updated_at
             ) VALUES (?, ?, 0, 0, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE id = id',
            [$userId, $videoId]
        );

        $progress = $this->db->fetchAssociative(
            'SELECT id, revision
             FROM progress
             WHERE user_id = ? AND video_id = ?
             FOR UPDATE',
            [$userId, $videoId]
        );

        if ($progress === false) {
            throw new \LogicException('Progress row was not created.');
        }

        return $progress;
    }

    private function preferencesForSave(
        User $user,
        array $video,
        array $changes,
    ): array {
        $stored = $this->db->fetchAssociative(
            'SELECT audio_track_id, subtitle_track_id, subtitles_enabled
             FROM user_video_preference
             WHERE user_id = ? AND video_id = ?
             FOR UPDATE',
            [$user->getId(), $video['id']]
        );

        $result = [
            'audioTrackId' => $stored === false
                ? null
                : $stored['audio_track_id'],
            'subtitleTrackId' => $stored === false
                ? null
                : $stored['subtitle_track_id'],
            'subtitlesEnabled' => $stored === false
                ? $user->isSubtitlesEnabled()
                : (bool) $stored['subtitles_enabled'],
        ];

        foreach ([
            'audioTrackId' => 'audio',
            'subtitleTrackId' => 'subtitle',
        ] as $field => $type) {
            if (array_key_exists($field, $changes)) {
                $id = $changes[$field];

                if (
                    $id !== null
                    && !$this->trackAvailable($id, $type, $video)
                ) {
                    throw new ApiException(
                        409,
                        'playback.track_unavailable'
                    );
                }

                $result[$field] = $id;
                continue;
            }

            // No conservar una referencia a otra versión del original.
            $id = $result[$field];

            $result[$field] = $id !== null
                && $this->trackAvailable((int) $id, $type, $video)
                    ? (int) $id
                    : null;
        }

        if (array_key_exists('subtitlesEnabled', $changes)) {
            $result['subtitlesEnabled'] = $changes['subtitlesEnabled'];
        }

        return $result;
    }

    private function trackAvailable(
        int $trackId,
        string $type,
        array $video,
    ): bool {
        if (
            $video['current_source_id'] === null
            || $video['source_status'] !== 'ready'
        ) {
            return false;
        }

        return $this->db->fetchOne(
            "SELECT id
             FROM video_track
             WHERE id = ?
               AND video_id = ?
               AND source_id = ?
               AND type = ?
               AND origin IN ('embedded', 'external')
               AND processing_status = 'ready'
               AND playback_storage_key IS NOT NULL
               AND TRIM(playback_storage_key) <> ''
             FOR SHARE",
            [
                $trackId,
                $video['id'],
                $video['current_source_id'],
                $type,
            ]
        ) !== false;
    }

    private function state(User $user, array $video): array
    {
        /*
         * Leer posición y preferencias en una sola consulta.
         * En save() la fila de progreso sigue bloqueada.
         */
        $row = $this->db->fetchAssociative(
            'SELECT
                p.progress_seconds,
                p.completed,
                p.revision,
                p.updated_at,
                ps.public_id AS last_session_public_id,
                pref.audio_track_id,
                pref.subtitle_track_id,
                pref.subtitles_enabled
             FROM video v
             LEFT JOIN progress p
                ON p.video_id = v.id AND p.user_id = ?
             LEFT JOIN playback_session ps
                ON ps.id = p.last_session_id
             LEFT JOIN user_video_preference pref
                ON pref.video_id = v.id AND pref.user_id = ?
             WHERE v.id = ?',
            [$user->getId(), $user->getId(), $video['id']]
        );

        if ($row === false) {
            throw new ApiException(404, 'error.not_found');
        }

        $audioId = $row['audio_track_id'] === null
            ? null
            : (int) $row['audio_track_id'];

        $subtitleId = $row['subtitle_track_id'] === null
            ? null
            : (int) $row['subtitle_track_id'];

        if (
            $audioId !== null
            && !$this->trackAvailable($audioId, 'audio', $video)
        ) {
            $audioId = null;
        }

        if (
            $subtitleId !== null
            && !$this->trackAvailable($subtitleId, 'subtitle', $video)
        ) {
            $subtitleId = null;
        }

        return [
            'videoPublicId'        => $video['public_id'],
            'sourcePublicId'       => $video['source_public_id'],
            'positionSeconds'      => (int) ($row['progress_seconds'] ?? 0),
            'completed'            => (bool) ($row['completed'] ?? false),

            // Evitar pérdida de precisión de BIGINT en clientes JavaScript.
            'revision'             => (string) ($row['revision'] ?? 0),

            'lastSessionPublicId'  => $row['last_session_public_id'],
            'updatedAt'            => $row['updated_at'],
            'preferences'          => [
                'audioTrackId'     => $audioId,
                'subtitleTrackId'  => $subtitleId,
                'subtitlesEnabled' => $row['subtitles_enabled'] === null
                                      ? $user->isSubtitlesEnabled()
                                      : (bool) $row['subtitles_enabled'],
            ],
        ];
    }

    private function duration(array $video): ?int
    {
        $duration = $video['duration_seconds'];

        if (
            is_numeric($duration)
            && is_finite((float) $duration)
            && (float) $duration > 0
        ) {
            return (int) ceil((float) $duration);
        }

        return (int) $video['duration'] > 0
            ? (int) $video['duration']
            : null;
    }

    private function now(): string
    {
        return (string) $this->db->fetchOne('SELECT CURRENT_TIMESTAMP');
    }
}
