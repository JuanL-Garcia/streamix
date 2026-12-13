<?php

declare(strict_types = 1);

namespace App\Service;

use App\DTO\Media\MediaJobClaim;
use Doctrine\DBAL\Connection;

final class MediaJobPublication
{
    public function __construct(
        private readonly MediaJobWriter $jobs,
        private readonly OutboxWriter $outbox,
        #[\Symfony\Component\DependencyInjection\Attribute\Autowire('%app.public_url%')] private readonly string $publicUrl = '',
    ) {
    }

    public function commit(
        Connection $db,
        MediaJobClaim $claim,
        array $output,
    ): void {
        if (!$db->isTransactionActive()) {
            throw new \LogicException('Publication requires a transaction.');
        }

        if ($claim->stage === 'cleanup_source') {
            $this->notify(
                $claim,
                'video_source.deleted',
                ['status' => 'deleted']
            );

            return;
        }

        if ($claim->stage === 'extract_audio') {
            $this->jobs->create(
                 $claim->sourcePublicId,
                 $claim->videoPublicId,
                 $claim->generation,
                 'prepare_audio',
                 $claim->trackId,
                [
                    'extractedStorageKey' => $output['extractedStorageKey'],
                ]
            );

            return;
        }

        $source = $db->fetchAssociative(
            'SELECT id, video_id, status, duration_seconds
             FROM video_source
             WHERE public_id = ?
             FOR UPDATE',
            [$claim->sourcePublicId]
        );

        if ($source === false) {
            throw new \LogicException('media.source_missing');
        }

        if ($claim->stage === 'prepare_video') {
            $db->executeStatement(
                'UPDATE video_source
                 SET playback_storage_key = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?',
                [$output['playbackStorageKey'], $source['id']]
            );
        } elseif ($claim->stage === 'prepare_subtitle'
            && ($output['warningCode'] ?? null) === 'media.subtitle_codec_unsupported'
        ) {
            $affected = $db->executeStatement(
                "UPDATE video_track SET processing_status = 'missing',
                 playback_storage_key = NULL, processing_error = ?,
                 updated_at = CURRENT_TIMESTAMP
                 WHERE id = ? AND source_id = ? AND video_id = ?",
                [$output['warningCode'], $claim->trackId, $source['id'], $source['video_id']]
            );
            if ($affected !== 1) {
                throw new \LogicException('media.track_missing');
            }
            $this->notify($claim, 'video_track.processing_warning',
                ['trackId' => $claim->trackId, 'warningCode' => $output['warningCode']]);
        } else {
            $affected = $db->executeStatement(
                "UPDATE video_track
                 SET processing_status = 'ready',
                     playback_storage_key = ?,
                     processing_error = NULL,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?
                   AND source_id = ?
                   AND video_id = ?",
                [
                    $output['playbackStorageKey'],
                    $claim->trackId,
                    $source['id'],
                    $source['video_id'],
                ]
            );

            if ($affected !== 1) {
                throw new \LogicException('media.track_missing');
            }

            $this->notify(
                $claim,
                'video_track.playback_ready',
                ['trackId' => $claim->trackId]
            );
        }

        $video = $db->fetchAssociative(
            'SELECT id, current_source_id
             FROM video
             WHERE id = ?
             FOR UPDATE',
            [$source['video_id']]
        );

        // Una pista externa puede terminar para una fuente ya activa.
        if (
            $video['current_source_id'] !== null
            && (int) $video['current_source_id'] === (int) $source['id']
            && $source['status'] === 'ready'
        ) {
            return;
        }

        $latestId = $db->fetchOne(
            'SELECT id
             FROM video_source
             WHERE video_id = ?
             ORDER BY version DESC
             LIMIT 1
             FOR UPDATE',
            [$source['video_id']]
        );

        if ((int) $latestId !== (int) $source['id']) {
            // Guardar el trabajo no autoriza activar una versión antigua.
            return;
        }

        $unfinished = (int) $db->fetchOne(
            "SELECT COUNT(*)
             FROM media_job j
             WHERE source_public_id = ?
               AND JSON_UNQUOTE(
                   JSON_EXTRACT(input_metadata, '$.generation')
               ) = ?
               AND stage IN (
                   'extract_audio',
                   'prepare_video',
                   'prepare_audio',
                   'prepare_subtitle'
               )
               AND public_id <> ?
               AND status <> 'succeeded'
               AND NOT EXISTS (
                   SELECT 1 FROM media_job newer
                   WHERE newer.source_public_id = j.source_public_id
                     AND newer.stage = j.stage
                     AND newer.track_id <=> j.track_id
                     AND JSON_UNQUOTE(JSON_EXTRACT(newer.input_metadata, '$.generation')) = ?
                     AND newer.id > j.id
               )",
            [
                $claim->sourcePublicId,
                $claim->generation,
                $claim->jobPublicId,
                $claim->generation,
            ]
        );

        $unavailableTracks = (int) $db->fetchOne(
            "SELECT COUNT(*)
             FROM video_track
             WHERE source_id = ?
               AND processing_status NOT IN ('missing', 'retired')
               AND (
                   processing_status <> 'ready'
                   OR playback_storage_key IS NULL
                   OR playback_storage_key = ''
               )",
            [$source['id']]
        );

        $videoKey = $db->fetchOne(
            'SELECT playback_storage_key
             FROM video_source
             WHERE id = ?',
            [$source['id']]
        );

        if (
            $unfinished !== 0
            || $unavailableTracks !== 0
            || !is_string($videoKey)
            || $videoKey === ''
        ) {
            return;
        }

        $db->executeStatement(
            "UPDATE video_source
             SET status = 'ready',
                 error_code = NULL,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?",
            [$source['id']]
        );

        $db->executeStatement(
            'UPDATE video
             SET current_source_id = ?, thumbnail = ?,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?',
            [$source['id'], rtrim($this->publicUrl, '/').'/uploads/thumbnails/'.$claim->sourcePublicId.'.jpg', $source['video_id']]
        );

        // Conservar la duración existente si el análisis la desconoce.
        if (
            is_numeric($source['duration_seconds'])
            && (float) $source['duration_seconds'] > 0
        ) {
            $db->executeStatement(
                'UPDATE video SET duration = ? WHERE id = ?',
                [
                    (int) ceil((float) $source['duration_seconds']),
                    $source['video_id'],
                ]
            );
        }

        $this->notify(
            $claim,
            'video_source.playback_ready',
            ['status' => 'ready']
        );
    }

    private function notify(
        MediaJobClaim $claim,
        string $eventType,
        array $data,
    ): void {
        $this->outbox->enqueue(
            eventType: $eventType,
            destination: 'mercure',
            aggregateId: $claim->sourcePublicId,
            payload: [
                'sourcePublicId' => $claim->sourcePublicId,
                ...$data,
            ],
            topic: 'urn:video-source:'.$claim->sourcePublicId,
            deduplicationKey: $eventType.':'.$claim->jobPublicId,
        );
    }
}
