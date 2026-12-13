<?php

declare(strict_types = 1);

namespace App\Service;

use App\Exception\ApiException;
use Doctrine\DBAL\Connection;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

/**
 * Servicio que construye las respuestas HLS
 * 
 * Cada URL queda vinculada a la salida de video y, para subtítulos, también a su propia salida. 
 * Si se reemplazan, las URLs anteriores no deben resolver silenciosamente al archivo nuevo.
 * 
 * Por ahora cada subtítulo se entrega como un solo segmento WebVTT que cubre la duración del video. 
 * Esto aprovecha los archivos actuales y evita crear copias físicas adicionales.
 */

final class HlsPresentationService
{
    public function __construct(
        private readonly Connection $connection,
        private readonly MediaDeliveryService $delivery,
        private readonly MediaDeliveryStorage $storage,
        private readonly HlsMasterPlaylistBuilder $builder,
        private readonly UrlGeneratorInterface $urls,
    ) {
    }

    public function master(
        string $sourcePublicId,
        string $videoOutputId,
        bool $administrator,
    ): string {
        $context = $this->context(
            $sourcePublicId,
            $videoOutputId,
            $administrator
        );

        $sourcePublicId = $context['sourcePublicId'];
        $audio = [];
        $subtitles = [];

        foreach ($context['tracks'] as $track) {
            $type = $track['type'];
            $key = $track['playback_storage_key'];

            $outputId = $this->storage->outputId(
                $sourcePublicId,
                $key,
                $type
            );

            // Comprueba que la entrada publicada existe.
            $this->storage->resolve(
                $sourcePublicId,
                $key,
                $type,
                $outputId,
                $type === 'subtitle' ? 'track.vtt' : 'index.m3u8'
            );

            $metadata = $this->metadata(
                $context,
                $key,
                $type,
                (int) $track['id']
            );

            $item = [
                'id' => (int) $track['id'],
                'locale' => (string) $track['locale'],
                'label' => $track['label'],
                'isDefault' => (bool) $track['is_default'],
                'isForced' => (bool) $track['is_forced'],
            ];

            if ($type === 'audio') {
                $item['peakBandwidth'] = $this->positiveInt(
                    $metadata['hls']['peakBandwidth'] ?? null
                );

                $item['url'] = $this->urls->generate(
                    'media_delivery_track',
                    [
                        'sourcePublicId' => $sourcePublicId,
                        'trackId' => $track['id'],
                        'outputId' => $outputId,
                        'filename' => 'index.m3u8',
                    ]
                );

                $audio[] = $item;
                continue;
            }

            $bytes = $this->positiveInt(
                $metadata['hls']['bytes'] ?? null
            );

            // La respuesta añade una línea X-TIMESTAMP-MAP.
            $bytes += strlen($this->timestampMap($context)) + 1;

            $item['peakBandwidth'] = max(
                1,
                (int) ceil(
                    ($bytes * 8) / $context['durationSeconds']
                )
            );

            $item['playlistUrl'] = $this->subtitleUrl(
                $context,
                (int) $track['id'],
                $outputId,
                'index.m3u8'
            );

            $subtitles[] = $item;
        }

        return $this->builder->build(
            $this->urls->generate(
                'media_delivery_video',
                [
                    'sourcePublicId' => $sourcePublicId,
                    'outputId' => $context['videoOutputId'],
                    'filename' => 'index.m3u8',
                ]
            ),
            $this->positiveInt(
                $context['videoMetadata']['hls']['peakBandwidth'] ?? null
            ),
            $audio,
            $subtitles
        );
    }

    public function subtitle(
        string $sourcePublicId,
        string $videoOutputId,
        int $trackId,
        string $outputId,
        string $filename,
        bool $administrator,
    ): string {
        $context = $this->context(
            $sourcePublicId,
            $videoOutputId,
            $administrator
        );

        $track = null;

        foreach ($context['tracks'] as $candidate) {
            if (
                (int) $candidate['id'] === $trackId
                && $candidate['type'] === 'subtitle'
            ) {
                $track = $candidate;
                break;
            }
        }

        if ($track === null) {
            throw new ApiException(404, 'error.not_found');
        }

        $file = $this->storage->resolve(
            $context['sourcePublicId'],
            $track['playback_storage_key'],
            'subtitle',
            strtolower($outputId),
            'track.vtt'
        );

        $metadata = $this->metadata(
            $context,
            $track['playback_storage_key'],
            'subtitle',
            $trackId
        );

        $expectedBytes = $this->positiveInt(
            $metadata['hls']['bytes'] ?? null
        );

        if ($filename === 'index.m3u8') {
            $duration = $context['durationSeconds'];

            return implode("\n", [
                '#EXTM3U',
                '#EXT-X-VERSION:3',
                '#EXT-X-TARGETDURATION:'.(int) ceil($duration),
                '#EXT-X-MEDIA-SEQUENCE:0',
                '#EXT-X-PLAYLIST-TYPE:VOD',
                '#EXTINF:'.number_format($duration, 6, '.', '').',',
                $this->subtitleUrl(
                    $context,
                    $trackId,
                    strtolower($outputId),
                    'track.vtt'
                ),
                '#EXT-X-ENDLIST',
                '',
            ]);
        }

        if ($filename !== 'track.vtt') {
            throw new ApiException(404, 'error.not_found');
        }

        $size = filesize($file['path']);

        if (
            $size === false
            || $size !== $expectedBytes
            || $size > 20 * 1024 * 1024
        ) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        $text = file_get_contents($file['path']);

        if (
            $text === false
            || !str_starts_with($text, 'WEBVTT')
            || str_contains($text, 'X-TIMESTAMP-MAP')
        ) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        $newline = strpos($text, "\n");

        if ($newline === false) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        // Mantiene intactos los cues y añade el mapa al encabezado.
        return substr($text, 0, $newline + 1)
            .$this->timestampMap($context)."\n"
            .substr($text, $newline + 1);
    }

    private function context(
        string $sourcePublicId,
        string $videoOutputId,
        bool $administrator,
    ): array {
        $context = $this->delivery->hlsContext(
            strtolower($sourcePublicId),
            $administrator
        );

        $key = $context['source']['playback_storage_key'];

        // También comprueba que esta URL corresponde a la salida actual.
        $this->storage->resolve(
            $context['sourcePublicId'],
            $key,
            'video',
            strtolower($videoOutputId),
            'index.m3u8'
        );

        $metadata = $this->metadata(
            $context,
            $key,
            'video',
            null
        );

        $duration = $metadata['durationSeconds'] ?? null;
        $timestamp = $metadata['hls']['timestampMap90k'] ?? null;

        if (
            !is_numeric($duration)
            || !is_finite((float) $duration)
            || (float) $duration <= 0
            || !is_int($timestamp)
            || $timestamp < 0
            || $timestamp >= (1 << 33)
        ) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        $context['videoOutputId'] = strtolower($videoOutputId);
        $context['videoMetadata'] = $metadata;
        $context['durationSeconds'] = (float) $duration;

        return $context;
    }

    private function metadata(
        array $context,
        string $key,
        string $type,
        ?int $trackId,
    ): array {
        // La clave ya fue validada por MediaDeliveryStorage.
        $parts = explode('/', $key);
        $jobPublicId = $parts[1];

        $json = $this->connection->fetchOne(
            "SELECT output_metadata
             FROM media_job
             WHERE public_id = ?
               AND source_public_id = ?
               AND video_public_id = ?
               AND stage = ?
               AND track_id <=> ?
               AND status = 'succeeded'",
            [
                $jobPublicId,
                $context['sourcePublicId'],
                $context['source']['video_public_id'],
                'prepare_'.$type,
                $trackId,
            ]
        );

        if (!is_string($json)) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        try {
            $metadata = json_decode($json, true, 64, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        if (
            !is_array($metadata)
            || ($metadata['playbackStorageKey'] ?? null) !== $key
            || ($metadata['hls']['schemaVersion'] ?? null) !== 2
        ) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        return $metadata;
    }

    private function timestampMap(array $context): string
    {
        return 'X-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:'
            .$context['videoMetadata']['hls']['timestampMap90k'];
    }

    private function subtitleUrl(
        array $context,
        int $trackId,
        string $outputId,
        string $filename,
    ): string {
        return $this->urls->generate(
            'media_hls_subtitle',
            [
                'sourcePublicId' => $context['sourcePublicId'],
                'videoOutputId' => $context['videoOutputId'],
                'trackId' => $trackId,
                'outputId' => $outputId,
                'filename' => $filename,
            ]
        );
    }

    private function positiveInt(mixed $value): int
    {
        if (!is_int($value) || $value <= 0) {
            throw new ApiException(409, 'media_hls.metadata_unavailable');
        }

        return $value;
    }
}