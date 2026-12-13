<?php

declare(strict_types=1);

namespace App\Service;

use App\DTO\Videos\UpdateVideoTrackDTO;
use App\Exception\ApiException;
use Doctrine\DBAL\Connection;

final class VideoTrackAdminService
{
    public function __construct(
        private readonly Connection $connection,
        private readonly VideoTrackDefaults $defaults,
        private readonly MediaJobPlanner $jobPlanner,
    ) {
    }

    public function list(string $sourcePublicId): array
    {
        $source = $this->connection->fetchAssociative(
            'SELECT id, video_id FROM video_source WHERE public_id = ?',
            [strtolower($sourcePublicId)]
        );

        if ($source === false) {
            throw new ApiException(404, 'video_track.not_found');
        }

        $tracks = $this->connection->fetchAllAssociative(
            <<<'SQL'
            SELECT 
                id, video_id, type, 
                locale, label, codec, 
                is_default, is_forced, track_index, 
                created_at, updated_at, origin, 
                processing_status, original_storage_key, playback_storage_key, 
                detected_language, detected_label, source_default, 
                source_forced, channels, channel_layout, 
                sample_rate, metadata_overrides, processing_error, 
                source_id
            FROM video_track
            WHERE source_id = :source AND video_id = :video
            ORDER BY type, id
            SQL,
            [
                'source' => $source['id'],
                'video'  => $source['video_id'],
            ]
        );

        return array_map($this->payload(...), $tracks);
    }

    public function update(
        string $sourcePublicId,
        int $trackId,
        UpdateVideoTrackDTO $dto,
    ): array {
        return $this->connection->transactional(
            function () use ($sourcePublicId, $trackId, $dto): array {
                $source = $this->lockSource($sourcePublicId);

                $track = $this->connection->fetchAssociative(
                    <<<'SQL'
                    SELECT 
                        id, video_id, type, 
                        locale, label, codec, 
                        is_default, is_forced, track_index, 
                        created_at, updated_at, origin, 
                        processing_status, original_storage_key, playback_storage_key, 
                        detected_language, detected_label, source_default, 
                        source_forced, channels, channel_layout, 
                        sample_rate, metadata_overrides, processing_error, 
                        source_id
                    FROM video_track
                    WHERE id = :track
                      AND source_id = :source
                      AND video_id = :video
                    FOR UPDATE
                    SQL,
                    [
                        'track'  => $trackId,
                        'source' => $source['id'],
                        'video'  => $source['video_id'],
                    ]
                );

                if ($track === false) {
                    throw new ApiException(404, 'video_track.not_found');
                }

                $this->applyChanges($track, $dto);
                $this->defaults->normalize((int) $source['id']);

                return $this->payload(
                    $this->connection->fetchAssociative(
                        'SELECT 
                            id, video_id, type, 
                            locale, label, codec, 
                            is_default, is_forced, track_index, 
                            created_at, updated_at, origin, 
                            processing_status, original_storage_key, playback_storage_key, 
                            detected_language, detected_label, source_default, 
                            source_forced, channels, channel_layout, 
                            sample_rate, metadata_overrides, processing_error, 
                            source_id
                         FROM video_track 
                         WHERE id = ?',
                        [$trackId]
                    )
                );
            }
        );
    }

    public function createExternal(
        string $sourcePublicId,
        UpdateVideoTrackDTO $metadata,
        string $storageKey,
        string $codec,
        bool &$commitMayHaveRun,
    ): array {
        return $this->connection->transactional(
            function () use (
                $sourcePublicId,
                $metadata,
                $storageKey,
                $codec,
                &$commitMayHaveRun,
            ): array {
                $source = $this->lockSource($sourcePublicId);
                $now = $this->connection->fetchOne(
                    'SELECT CURRENT_TIMESTAMP'
                );

                $this->connection->insert('video_track', [
                    'video_id'             => $source['video_id'],
                    'source_id'            => $source['id'],
                    'type'                 => 'subtitle',
                    'locale'               => $metadata->changes['locale'],
                    'label'                => $metadata->changes['label'],
                    'codec'                => $codec,
                    'is_default'           => 0,
                    'is_forced'            => 0,
                    'track_index'          => null,
                    'origin'               => 'external',
                    'processing_status'    => 'pending',
                    'original_storage_key' => $storageKey,
                    'playback_storage_key' => null,
                    'source_default'       => 0,
                    'source_forced'        => 0,
                    'created_at'           => $now,
                    'updated_at'           => $now,
                ]);

                $id = (int) $this->connection->lastInsertId();

                $track = $this->connection->fetchAssociative(
                    'SELECT 
                        id, video_id, type, 
                        locale, label, codec, 
                        is_default, is_forced, track_index, 
                        created_at, updated_at, origin, 
                        processing_status, original_storage_key, playback_storage_key, 
                        detected_language, detected_label, source_default, 
                        source_forced, channels, channel_layout, 
                        sample_rate, metadata_overrides, processing_error, 
                        source_id 
                    FROM video_track 
                    WHERE id = ?',
                    [$id]
                );

                $this->applyChanges($track, $metadata);
                $this->defaults->normalize((int) $source['id']);

                $result = $this->payload(
                    $this->connection->fetchAssociative(
                        'SELECT 
                            id, video_id, type, 
                            locale, label, codec, 
                            is_default, is_forced, track_index, 
                            created_at, updated_at, origin, 
                            processing_status, original_storage_key, playback_storage_key, 
                            detected_language, detected_label, source_default, 
                            source_forced, channels, channel_layout, 
                            sample_rate, metadata_overrides, processing_error, 
                            source_id
                         FROM video_track 
                         WHERE id = ?',
                        [$id]
                    )
                );

                if($source['processing_generation'] !== null &&
                   in_array(
                        $source['status'], 
                        ['probed', 'ready'],
                        true
                    )
                ){
                    $this->jobPlanner->scheduleExternalTrack($id);
                }

                // Un error posterior podría significar un commit ambiguo.
                $commitMayHaveRun = true;

                return $result;
            }
        );
    }

    private function lockSource(string $publicId): array
    {
        $publicId = strtolower($publicId);

        $videoId = $this->connection->fetchOne(
            'SELECT video_id FROM video_source WHERE public_id = ?',
            [$publicId]
        );

        if ($videoId === false) {
            throw new ApiException(404, 'video_track.not_found');
        }

        $video = $this->connection->fetchOne(
            'SELECT id FROM video WHERE id = ? FOR UPDATE',
            [$videoId]
        );

        $source = $this->connection->fetchAssociative(
            'SELECT 
                id, public_id, version, 
                storage_key, original_filename, size_bytes, 
                sha256, status, probe_metadata, 
                duration_seconds, playback_storage_key, error_code, 
                attempts, claim_token, locked_until, 
                created_at, updated_at, video_id, processing_generation
             FROM video_source 
             WHERE public_id = ? FOR UPDATE',
            [$publicId]
        );

        if (
            $video === false
            || $source === false
            || (int) $source['video_id'] !== (int) $videoId
        ) {
            throw new ApiException(404, 'video_track.not_found');
        }

        return $source;
    }

    private function applyChanges(
        array $track,
        UpdateVideoTrackDTO $dto,
    ): void {
        if (
            $track['type'] === 'audio'
            && ($dto->changes['isForced'] ?? false) === true
        ) {
            throw new ApiException(400, 'video_track.forced_subtitles_only');
        }

        $overrides = json_decode(
            $track['metadata_overrides'] ?? '{}',
            true,
            32,
            JSON_THROW_ON_ERROR
        );

        $columns = [
            'locale'    => 'locale',
            'label'     => 'label',
            'isDefault' => 'is_default',
            'isForced'  => 'is_forced',
        ];

        $values = [];

        foreach ($dto->changes as $field => $value) {
            $values[$columns[$field]] = is_bool($value) ? (int) $value : $value;
            $overrides[$field] = true;
        }

        if (($dto->changes['isDefault'] ?? false) === true) {
            /*
             * Guardar false como corrección manual en las demás pistas
             * evita que ffprobe restaure sus valores predeterminados.
             */
            $this->connection->executeStatement(
                <<<'SQL'
                UPDATE video_track
                SET
                    is_default = 0,
                    metadata_overrides = JSON_SET(
                        COALESCE(metadata_overrides, JSON_OBJECT()),
                        '$.isDefault',
                        TRUE
                    ),
                    updated_at = CURRENT_TIMESTAMP
                WHERE source_id = :source
                  AND video_id = :video
                  AND type = :type
                  AND id <> :id
                SQL,
                [
                    'source' => $track['source_id'],
                    'video'  => $track['video_id'],
                    'type'   => $track['type'],
                    'id'     => $track['id'],
                ]
            );
        }

        $values['metadata_overrides'] = json_encode(
            $overrides,
            JSON_THROW_ON_ERROR
        );

        $values['updated_at'] = $this->connection->fetchOne(
            'SELECT CURRENT_TIMESTAMP'
        );

        $this->connection->update(
            'video_track',
            $values,
            ['id' => $track['id']]
        );
    }

    private function payload(array $track): array
    {
        return [
            'id'         => (int) $track['id'],
            'sourceId'   => (int) $track['source_id'],
            'type'       => $track['type'],
            'locale'     => $track['locale'],
            'label'      => $track['label'],
            'isDefault'  => (bool) $track['is_default'],
            'isForced'   => (bool) $track['is_forced'],
            'codec'      => $track['codec'],
            'origin'     => $track['origin'],
            'trackIndex' => $track['track_index'] === null
                ? null
                : (int) $track['track_index'],
            'processingStatus'  => $track['processing_status'],
            'processingError'   => $track['processing_error'],
            'detectedLanguage'  => $track['detected_language'],
            'detectedLabel'     => $track['detected_label'],
            'sourceDefault'     => (bool) $track['source_default'],
            'sourceForced'      => (bool) $track['source_forced'],
            'metadataOverrides' => (object) json_decode(
                $track['metadata_overrides'] ?? '{}',
                true,
                32,
                JSON_THROW_ON_ERROR
            ),
        ];
    }
}