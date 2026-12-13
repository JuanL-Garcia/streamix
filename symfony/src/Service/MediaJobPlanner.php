<?php

declare(strict_types = 1);

namespace App\Service;

use App\Entity\MediaJob;
use Doctrine\DBAL\Connection;

final class MediaJobPlanner
{
    public function __construct(
        private readonly Connection $connection,
        private readonly MediaJobWriter $jobs,
    ) {
    }

    public function scheduleSource(string $sourcePublicId): array
    {
        return $this->connection->transactional(
            function () use ($sourcePublicId): array {
                [$source, $video] = $this->lockSource($sourcePublicId);

                if ($source['status'] !== 'probed') {
                    throw new \DomainException('media.source_not_probed');
                }

                $latestId = $this->connection->fetchOne(
                    'SELECT id 
                     FROM video_source
                     WHERE video_id = ?
                     ORDER BY version DESC
                     LIMIT 1
                     FOR UPDATE',
                    [$source['video_id']]
                );

                if ((int) $latestId !== (int) $source['id']) {
                    throw new \DomainException('media.source_superseded');
                }

                if (
                    $video['current_source_id'] !== null
                    && (int) $video['current_source_id'] === (int) $source['id']
                ) {
                    throw new \DomainException('media.active_source_rebuild_unsupported');
                }

                $metadata = json_decode(
                    $source['probe_metadata'] ?? '{}',
                    true,
                    64,
                    JSON_THROW_ON_ERROR
                );

                if (($metadata['analysisVersion'] ?? 0) < 1) {
                    throw new \DomainException('media.analysis_incomplete');
                }

                $videoStream = null;

                foreach ($metadata['streams'] ?? [] as $stream) {
                    if (
                        ($stream['type'] ?? null) === 'video'
                        && !($stream['attachedPicture'] ?? false)
                    ) {
                        $videoStream = $stream;
                        break;
                    }
                }

                if (
                    $videoStream === null
                    || !is_int($videoStream['index'] ?? null)
                    || $videoStream['index'] < 0
                ) {
                    throw new \DomainException('media.video_stream_missing');
                }

                // Este perfil todavía no implementa conversión HDR a SDR.
                if (in_array(
                    $videoStream['colorTransfer'] ?? null,
                    ['smpte2084', 'arib-std-b67'],
                    true
                )) {
                    throw new \DomainException('media.hdr_profile_unsupported');
                }

                foreach ($videoStream['sideData'] ?? [] as $sideData) {
                    if (stripos(json_encode($sideData), 'dovi') !== false) {
                        throw new \DomainException('media.hdr_profile_unsupported');
                    }
                }

                $generation = $source['processing_generation'];

                if ($generation === null) {
                    $generation = (new MediaJob())->getPublicId();

                    $this->connection->executeStatement(
                        'UPDATE video_source
                         SET processing_generation = ?,
                             updated_at = CURRENT_TIMESTAMP
                         WHERE id = ?',
                        [$generation, $source['id']]
                    );
                }

                $result = [];

                $result[] = $this->jobs->create(
                    $source['public_id'],
                    $video['public_id'],
                    $generation,
                    'prepare_video',
                    null,
                    [
                        'profile'          => 'hls-sdr-v1',
                        'sourceStorageKey' => $source['storage_key'],
                        'streamIndex'      => $videoStream['index'],
                        'expectedDuration' => $source['duration_seconds'],
                    ]
                );

                $tracks = $this->connection->fetchAllAssociative(
                    'SELECT
                        id, 
                        video_id, 
                        type, 
                        locale, 
                        label, 
                        codec, 
                        is_default, 
                        is_forced, 
                        track_index, 
                        created_at, 
                        updated_at, 
                        origin, 
                        processing_status, 
                        original_storage_key, 
                        playback_storage_key, 
                        detected_language, 
                        detected_label, 
                        source_default, 
                        source_forced, 
                        channels, 
                        channel_layout, 
                        sample_rate, 
                        metadata_overrides, 
                        processing_error, 
                        source_id
                     FROM video_track
                     WHERE source_id = ? AND video_id = ?
                     ORDER BY id
                     FOR UPDATE',
                    [$source['id'], $source['video_id']]
                );

                foreach ($tracks as $track) {
                    if (in_array(
                        $track['processing_status'],
                        ['missing', 'retired'],
                        true
                    )) {
                        continue;
                    }

                    $result[] = $this->scheduleTrack(
                        $source,
                        $video,
                        $generation,
                        $track
                    );
                }

                return $result;
            }
        );
    }

    public function scheduleExternalTrack(int $trackId): string
    {
        $sourcePublicId = $this->connection->fetchOne(
            'SELECT s.public_id
             FROM video_track t
             JOIN video_source s ON s.id = t.source_id
             WHERE t.id = ?',
            [$trackId]
        );

        if ($sourcePublicId === false) {
            throw new \DomainException('media.track_not_found');
        }

        return $this->connection->transactional(
            function () use ($sourcePublicId, $trackId): string {
                [$source, $video] = $this->lockSource($sourcePublicId);

                if (
                    !in_array($source['status'], ['probed', 'ready'], true)
                    || $source['processing_generation'] === null
                ) {
                    throw new \DomainException('media.source_not_scheduled');
                }

                $track = $this->connection->fetchAssociative(
                    'SELECT
                        id, 
                        video_id, 
                        type, 
                        locale, 
                        label, 
                        codec, 
                        is_default, 
                        is_forced, 
                        track_index, 
                        created_at, 
                        updated_at, 
                        origin, 
                        processing_status, 
                        original_storage_key, 
                        playback_storage_key, 
                        detected_language, 
                        detected_label, 
                        source_default, 
                        source_forced, 
                        channels, 
                        channel_layout, 
                        sample_rate, 
                        metadata_overrides, 
                        processing_error, 
                        source_id
                     FROM video_track
                     WHERE id = ? AND source_id = ? AND video_id = ?
                     FOR UPDATE',
                    [$trackId, $source['id'], $source['video_id']]
                );

                if (
                    $track === false
                    || $track['origin'] !== 'external'
                    || $track['type'] !== 'subtitle'
                    || in_array(
                        $track['processing_status'],
                        ['missing', 'retired'],
                        true
                    )
                ) {
                    throw new \DomainException('media.invalid_external_track');
                }

                return $this->scheduleTrack(
                    $source,
                    $video,
                    $source['processing_generation'],
                    $track
                );
            }
        );
    }

    private function scheduleTrack(
        array $source,
        array $video,
        string $generation,
        array $track,
    ): string {
        $external = $track['origin'] === 'external';

        if (!$external && $track['origin'] !== 'embedded') {
            throw new \DomainException('media.invalid_track_origin');
        }

        if (
            !$external
            && ($track['track_index'] === null || (int) $track['track_index'] < 0)
        ) {
            throw new \DomainException('media.invalid_stream_index');
        }

        if ($external && $track['type'] !== 'subtitle') {
            throw new \DomainException('media.invalid_external_track');
        }

        $stage = match ($track['type']) {
            'audio' => 'extract_audio',
            'subtitle' => 'prepare_subtitle',
            default => throw new \DomainException('media.invalid_track_type'),
        };

        $storageKey = $external
            ? $track['original_storage_key']
            : $source['storage_key'];

        if (!is_string($storageKey) || trim($storageKey) === '') {
            throw new \DomainException('media.input_missing');
        }

        return $this->jobs->create(
            $source['public_id'],
            $video['public_id'],
            $generation,
            $stage,
            (int) $track['id'],
            [
                'profile'          => 'hls-sdr-v1',
                'sourceStorageKey' => $storageKey,
                'streamIndex'      => $external
                    ? null
                    : (int) $track['track_index'],
                'origin'           => $track['origin'],
                'type'             => $track['type'],
                'codec'            => $track['codec'],
            ]
        );
    }

    private function lockSource(string $publicId): array
    {
        $videoId = $this->connection->fetchOne(
            'SELECT video_id FROM video_source WHERE public_id = ?',
            [$publicId]
        );

        if ($videoId === false) {
            throw new \DomainException('media.source_not_found');
        }

        $video = $this->connection->fetchAssociative(
            'SELECT id, public_id, current_source_id
             FROM video WHERE id = ? FOR UPDATE',
            [$videoId]
        );

        $source = $this->connection->fetchAssociative(
            'SELECT
                id, 
                public_id, 
                version, 
                storage_key,
                original_filename, 
                size_bytes, 
                sha256, 
                status, 
                probe_metadata, 
                duration_seconds, 
                playback_storage_key, 
                error_code, 
                attempts, 
                claim_token, 
                locked_until, 
                created_at, 
                updated_at, 
                video_id,
                processing_generation
             FROM video_source
             WHERE public_id = ? FOR UPDATE',
            [$publicId]
        );

        if (
            $video === false
            || $source === false
            || (int) $source['video_id'] !== (int) $video['id']
        ) {
            throw new \DomainException('media.source_not_found');
        }

        return [$source, $video];
    }
}