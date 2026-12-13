<?php

declare(strict_types = 1);

namespace App\Service;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class MediaOutputVerifier
{
    public function __construct(
        private readonly MediaProcessRunner $runner,

        #[Autowire(env: 'FFMPEG_BINARY')]
        private readonly string $ffmpeg,

        #[Autowire(env: 'FFPROBE_BINARY')]
        private readonly string $ffprobe,
    ) {
    }

    public function verifyHls(
        string $directory,
        string $expectedType,
        string $expectedCodec,
        callable $heartbeat,
    ): array {
        if (!in_array($expectedType, ['audio', 'video'], true)) {
            throw new \InvalidArgumentException('Invalid expected type.');
        }

        $playlist = $this->file($directory, 'index.m3u8');
        $size = filesize($playlist);

        if ($size === false || $size > 8 * 1024 * 1024) {
            throw new \RuntimeException('media.invalid_playlist');
        }

        $text = file_get_contents($playlist);

        if (
            $text === false
            || !str_starts_with($text, '#EXTM3U')
            || !str_contains($text, '#EXT-X-ENDLIST')
        ) {
            throw new \RuntimeException('media.incomplete_playlist');
        }

        $segments = [];
        $duration = 0.0;
        $expectSegment = false;

        $segmentMetrics = [];
        $targetDuration = null;

        foreach (preg_split('/\r\n|\r|\n/', $text) as $line) {
            $line = trim($line);

            if ($line === '') {
                continue;
            }

            // Nuestro perfil TS no genera referencias en atributos URI.
            if (preg_match('/\bURI\s*=/', $line) === 1) {
                throw new \RuntimeException('media.unexpected_playlist_uri');
            }

            if(str_starts_with($line, '#EXT-X-DISCONTINUITY')){
                throw new \RuntimeException('media.disconinous_timeline_unsupported');
            }

            if(str_starts_with($line, '#EXT-X-TARGETDURATION:')){
                if($targetDuration !== null || 
                   preg_match(
                        '/\A#EXT-X-TARGETDURATION:([1-9][0-9]*)\z/', 
                        $line, 
                        $matches
                   ) !== 1
                ){
                    throw new \RuntimeException('media.invalid_target_duration');
                }

                $targetDuration = (int)$matches[1];

                continue;
            }

            if (str_starts_with($line, '#EXTINF:')) {
                if (
                    $expectSegment
                    || preg_match(
                        '/^#EXTINF:([0-9]+(?:\.[0-9]+)?),/',
                        $line,
                        $matches
                    ) !== 1
                ) {
                    throw new \RuntimeException('media.invalid_duration');
                }

                $seconds = (float) $matches[1];

                if (!is_finite($seconds) || $seconds <= 0) {
                    throw new \RuntimeException('media.invalid_duration');
                }

                $duration += $seconds;
                $expectSegment = true;
                continue;
            }

            if (str_starts_with($line, '#')) {
                continue;
            }

            if (
                !$expectSegment
                || preg_match('/^segment_[0-9]{6,}\.ts$/D', $line) !== 1
                || isset($segments[$line])
            ) {
                throw new \RuntimeException('media.invalid_segment');
            }

            $segments[$line] = $this->file($directory, $line);

            $size = filesize($segments[$line]);

            if($size === false || $size <= 0){
                throw new \RuntimeException('media.invalid_segment_size');
            }
            
            $segmentMetrics[] = [
                'duration' => $seconds,
                'bytes'    => $size,
            ];

            $expectSegment = false;
        }

        if ($segments === [] || $expectSegment) {
            throw new \RuntimeException('media.incomplete_playlist');
        }

        if($targetDuration === null){
            throw new \RuntimeException('media.invalid_target_duration');
        }

        $peakBandwidth = $this->peakBandwidth(
            $segmentMetrics,
            $targetDuration
        );

        $firstSegment = reset($segments);

        $json = $this->runner->run(
            [
                $this->ffprobe,
                '-v', 'error',
                '-protocol_whitelist', 'file',
                '-show_entries', 'stream=codec_type,codec_name,start_pts,time_base',
                '-of', 'json',
                $firstSegment,
            ],
            $directory,
            $heartbeat,
            30
        );

        $metadata = json_decode(
            $json,
            true,
            32,
            JSON_THROW_ON_ERROR
        );

        $streams = $metadata['streams'] ?? [];

        if (
            count($streams) !== 1
            || $streams[0]['codec_type'] !== $expectedType
            || $streams[0]['codec_name'] !== $expectedCodec
        ) {
            throw new \RuntimeException('media.unexpected_output_stream');
        }

        $stream = $streams[0];
        if(($stream['time_base'] ?? null) !== '1/90000' || 
           !isset($stream['start_pts']) ||
           filter_var(
                $stream['start_pts'], 
                FILTER_VALIDATE_INT
           ) === false
        ){
            throw new \RuntimeException('media.output_timestamp_missing');
        }

        $firstTimestamp90k = (int)$stream['start_pts'];

        $this->runner->run(
            [
                $this->ffmpeg,
                '-hide_banner',
                '-nostdin',
                '-nostats',
                '-loglevel', 'error',
                '-xerror',
                '-protocol_whitelist', 'file',
                '-i', $playlist,
                '-map', '0:0',
                '-f', 'null',
                '-',
            ],
            $directory,
            $heartbeat,
            21_600
        );

        return [
            'durationSeconds' => $duration,
            'segmentCount'    => count($segments),
            'codec'           => $expectedCodec,
            'type'            => $expectedType,
            'hls'             => [
                'schemaVersion'     => 1,
                'targetDuration'    => $targetDuration,
                'peakBandwidth'     => $peakBandwidth,
                'firstTimestamp90k' => $firstTimestamp90k,
            ],
        ];
    }

    public function verifyWebVtt(
        string $directory,
        callable $heartbeat,
    ): void {
        $path = $this->file($directory, 'track.vtt');
        $size = filesize($path);

        if ($size === false || $size > 20 * 1024 * 1024) {
            throw new \RuntimeException('media.subtitle_output_too_large');
        }

        $text = file_get_contents($path);

        if (
            $text === false
            || !mb_check_encoding($text, 'UTF-8')
            || !str_starts_with($text, 'WEBVTT')
            || !str_contains($text, '-->')
        ) {
            throw new \RuntimeException('media.invalid_webvtt');
        }

        // Leer y convertir todos los cues, descartando la salida.
        $this->runner->run(
            [
                $this->ffmpeg,
                '-hide_banner',
                '-nostdin',
                '-nostats',
                '-loglevel', 'error',
                '-xerror',
                '-protocol_whitelist', 'file',
                '-f', 'webvtt',
                '-i', $path,
                '-map', '0:s:0',
                '-c:s', 'webvtt',
                '-f', 'webvtt',
                '-',
            ],
            $directory,
            $heartbeat,
            300,
            20 * 1024 * 1024
        );
    }

    private function file(string $directory, string $name): string
    {
        $root = realpath($directory);

        if ($root === false || is_link($directory)) {
            throw new \RuntimeException('media.invalid_output_directory');
        }

        $candidate = $root.'/'.$name;
        $resolved = realpath($candidate);

        if (
            is_link($candidate)
            || $resolved !== $candidate
            || !is_file($candidate)
            || !is_readable($candidate)
            || filesize($candidate) === 0
        ) {
            throw new \RuntimeException('media.output_missing');
        }

        return $candidate;
    }

    public function verifyExtractedAudio(
        string $directory,
        callable $heartbeat,
    ): void {
        $path = $this->file($directory, 'audio.mka');

        $json = $this->runner->run(
            [
                $this->ffprobe,
                '-v', 'error',
                '-protocol_whitelist', 'file',
                '-show_entries', 'stream=codec_type',
                '-of', 'json',
                $path,
            ],
            $directory,
            $heartbeat,
            30
        );

        $metadata = json_decode($json, true, 32, JSON_THROW_ON_ERROR);
        $streams = $metadata['streams'] ?? [];

        if (
            count($streams) !== 1
            || ($streams[0]['codec_type'] ?? null) !== 'audio'
        ) {
            throw new \RuntimeException('media.unexpected_output_stream');
        }

        $this->runner->run(
            [
                $this->ffmpeg,
                '-hide_banner',
                '-nostdin',
                '-nostats',
                '-loglevel', 'error',
                '-xerror',
                '-protocol_whitelist', 'file',
                '-i', $path,
                '-map', '0:a:0',
                '-f', 'null',
                '-',
            ],
            $directory,
            $heartbeat,
            7200
        );
    }

    /**
     * Calcula el pico sobre conjuntos consecutivos cuya duración
     * está entre 0.5 y 1.5 veces EXT-X-TARGETDURATION.
     *
     * @param list<array{duration: float, bytes: int}> $segments
     */
    private function peakBandwidth(
        array $segments,
        int $targetDuration,
    ): int {
        $minimumDuration = $targetDuration * 0.5;
        $maximumDuration = $targetDuration * 1.5;

        $peak = 0.0;
        $foundWindow = false;
        $count = count($segments);

        for ($start = 0; $start < $count; ++$start) {
            $duration = 0.0;
            $bytes = 0;

            for ($end = $start; $end < $count; ++$end) {
                $duration += $segments[$end]['duration'];
                $bytes += $segments[$end]['bytes'];

                if ($duration > $maximumDuration) {
                    break;
                }

                if ($duration >= $minimumDuration) {
                    $peak = max(
                        $peak,
                        ($bytes * 8) / $duration
                    );

                    $foundWindow = true;
                }
            }
        }

        // Presentaciones muy cortas pueden no alcanzar media
        // duración objetivo. Usamos su tasa completa como respaldo.
        if (!$foundWindow) {
            $duration = array_sum(array_column(
                $segments,
                'duration'
            ));

            $bytes = array_sum(array_column(
                $segments,
                'bytes'
            ));

            if ($duration <= 0 || $bytes <= 0) {
                throw new \RuntimeException(
                    'media.invalid_bandwidth'
                );
            }

            $peak = ($bytes * 8) / $duration;
        }

        if (!is_finite($peak) || $peak <= 0) {
            throw new \RuntimeException(
                'media.invalid_bandwidth'
            );
        }

        return (int) ceil($peak);
    }
}