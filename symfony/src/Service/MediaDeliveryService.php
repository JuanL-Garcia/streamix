<?php

declare(strict_types = 1);

namespace App\Service;

use App\Exception\ApiException;
use Doctrine\DBAL\Connection;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

final class MediaDeliveryService
{
    public function __construct(
        private readonly Connection $connection,
        private readonly MediaDeliveryStorage $storage,
        private readonly UrlGeneratorInterface $urls,
        private readonly ?ContentVisibility $visibility = null,
    ){
        // ...
    }

    public function describe(string $videoPublicId, bool $administrator): array {
        $sourcePublicId = $this->connection->fetchOne(
            'SELECT source.public_id
             FROM video
             JOIN video_source source
             ON source.id = video.current_source_id
             AND source.video_id = video.id
             WHERE video.public_id = ?',
             [strtolower($videoPublicId)]
        );

        if(!is_string($sourcePublicId)){
            throw new ApiException(404, 'error.not_found');
        }

        $source = $this->source($sourcePublicId, $administrator);
        $videoOutputId = $this->storage->outputId($sourcePublicId, $source['playback_storage_key'], 'video');
        $tracks = $this->connection->fetchAllAssociative(
            "SELECT
                id, type, locale, label,
                is_default, is_forced,
                playback_storage_key
             FROM video_track
             WHERE source_id = ?
                AND video_id = ?
                AND processing_status = 'ready'
                AND origin IN ('embedded', 'external')
                AND type IN ('audio', 'subtitle')
                AND playback_storage_key IS NOT NULL
                AND playback_storage_key <> ''
             ORDER BY type, id",
             [$source['id'], $source['video_id']]
        );

        $audio = [];
        $subtitles = [];

        foreach($tracks as $track){
            $operation = $track['type'];
            $filename = $operation === 'subtitle'
                        ? 'track.vtt'
                        : 'index.m3u8';

            $outputId = $this->storage
                             ->outputId(
                                $sourcePublicId, 
                                $track['playback_storage_key'], 
                                $operation
                            );

            $item = [
                'id'        => (int)$track['id'],
                'locale'    => $track['locale'],
                'label'     => $track['label'],
                'isDefault' => (bool)$track['is_default'],
                'isForced'  => (bool)$track['is_forced'],
                'url'       => $this->urls->generate(
                    'media_delivery_track',
                    [
                        'sourcePublicId' => $sourcePublicId,
                        'trackId'        => $track['id'],
                        'outputId'       => $outputId,
                        'filename'       => $filename,
                    ]
                ),
            ];

            if($operation === 'audio'){
                $audio[] = $item;
            } else {
                $subtitles[] = $item;
            }
        }

        return [
            'segments' => [
                'introStart' => isset($source['intro_start']) ? (int) $source['intro_start'] : null,
                'introEnd' => isset($source['intro_end']) ? (int) $source['intro_end'] : null,
                'creditsStart' => isset($source['credits_start']) ? (int) $source['credits_start'] : null,
                'creditsEnd' => isset($source['credits_end']) ? (int) $source['credits_end'] : null,
            ],
            'videoPublicId'  => $source['video_public_id'],
            'sourcePublicId' => $sourcePublicId,
            'videoUrl'       => $this->urls->generate(
                'media_delivery_video',
                [
                    'sourcePublicId' => $sourcePublicId,
                    'outputId'       => $videoOutputId,
                    'filename'       => 'index.m3u8',
                ]
            ),
            'audioTracks'    => $audio,
            'subtitleTracks' => $subtitles,
            'masterUrl'      => $this->urls->generate(
                'media_hls_master',
                [
                    'sourcePublicId' => $sourcePublicId,
                    'videoOutputId'  => $videoOutputId,
                ]
            ),

        ];
    }

    public function video(
        string $sourcePublicId,
        string $outputId,
        string $filename,
        bool $administrator,
    ): array {
        $source = $this->source($sourcePublicId, $administrator);

        return $this->storage->resolve(
            strtolower($sourcePublicId), 
            $source['playback_storage_key'], 
            'video', 
            $outputId, 
            $filename
        );
    }

    public function track(
        string $sourcePublicId,
        int $trackId,
        string $outputId,
        string $filename,
        bool $administrator,
    ): array {
        $source = $this->source($sourcePublicId, $administrator);

        $track = $this->connection->fetchAssociative(
            "SELECT type, playback_storage_key
             FROM video_track
             WHERE id = ?
                AND source_id = ?
                AND video_id = ?
                AND processing_status = 'ready'
                AND origin IN ('embedded', 'external')
                AND type IN ('audio', 'subtitle')
                AND playback_storage_key IS NOT NULL
                AND playback_storage_key <> ''",
             [
                $trackId,
                $source['id'],
                $source['video_id'],
             ]
        );

        if($track === false){
            throw new ApiException(404, 'error.not_found');
        }

        return $this->storage->resolve(
            strtolower($sourcePublicId),
            $track['playback_storage_key'],
            $track['type'],
            $outputId,
            $filename
        );

    }

    public function hlsContext(
        string $sourcePublicId,
        bool $administrator,
    ): array {
        $sourcePublicId = strtolower($sourcePublicId);
        $source = $this->source($sourcePublicId, $administrator);

        $tracks = $this->connection->fetchAllAssociative(
            "SELECT
                id, type, locale, label,
                is_default, is_forced,
                playback_storage_key
            FROM video_track
            WHERE source_id = ?
            AND video_id = ?
            AND processing_status = 'ready'
            AND origin IN ('embedded', 'external')
            AND type IN ('audio', 'subtitle')
            AND playback_storage_key IS NOT NULL
            AND playback_storage_key <> ''
            ORDER BY type, id",
            [$source['id'], $source['video_id']]
        );

        return [
            'sourcePublicId' => $sourcePublicId,
            'source'         => $source,
            'tracks'         => $tracks,
        ];
    }

    private function source(
        string $sourcePublicId,
        bool $administrator,
    ): array {
        $source = $this->connection->fetchAssociative(
            "SELECT
                source.id,
                source.video_id,
                source.playback_storage_key,
                video.public_id AS video_public_id,
                video.intro_start, video.intro_end, video.credits_start, video.credits_end,
                season.is_published AS season_published,
                series.is_published AS series_published, series.age_rating
             FROM video_source source
             JOIN video
               ON video.id = source.video_id
              AND video.current_source_id = source.id
             JOIN season ON season.id = video.season_id
             JOIN series ON series.id = season.series_id
             WHERE source.public_id = ?
               AND source.status = 'ready'
               AND source.playback_storage_key IS NOT NULL
               AND source.playback_storage_key <> ''",
            [strtolower($sourcePublicId)]
        );

        if (
            $source === false
            || (
                !$administrator
                && (
                    !(bool) $source['season_published']
                    || !(bool) $source['series_published']
                    || ((int) $source['age_rating'] === 18 && !($this->visibility?->allowsAdult() ?? false))
                )
            )
        ) {
            throw new ApiException(404, 'error.not_found');
        }

        return $source;
    }
}
