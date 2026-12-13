<?php

declare(strict_types=1);

namespace App\Service;

use App\Exception\MediaOutputAlreadyExistsException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class FfmpegService
{
    public function __construct(
        private readonly MediaProcessRunner $runner,

        #[Autowire(env: 'FFMPEG_BINARY')]
        private readonly string $binary,
    ) {
    }

    public function extractAudio(
        string $originalPath,
        int $streamIndex,
        string $outputDirectory,
        callable $heartbeat,
    ): string {
        $this->assertIndex($streamIndex);

        $outputDirectory = $this->requireEmptyOutputDirectory($outputDirectory);

        $output = $outputDirectory.'/audio.mka';

        $this->runner->run(
            [
                ...$this->baseCommand(),
                '-copyts',
                '-start_at_zero',
                '-protocol_whitelist', 'file',
                '-i', $originalPath,
                '-map', '0:'.$streamIndex,
                '-vn',
                '-sn',
                '-dn',
                '-map_metadata', '-1',
                '-map_chapters', '-1',
                '-c:a', 'copy',
                '-avoid_negative_ts', 'disabled',
                '-f', 'matroska',
                $output,
            ],
            $outputDirectory,
            $heartbeat,
            1800
        );

        return $output;
    }

    public function prepareVideo(
        string $originalPath,
        int $streamIndex,
        string $outputDirectory,
        callable $heartbeat,
    ): string {
        $this->assertIndex($streamIndex);

        $outputDirectory = $this->requireEmptyOutputDirectory($outputDirectory);

        $playlist = $outputDirectory.'/index.m3u8';

        $this->runner->run(
            [
                ...$this->baseCommand(),
                '-copyts',
                '-start_at_zero',
                '-protocol_whitelist', 'file',
                '-i', $originalPath,
                '-map', '0:'.$streamIndex,
                '-an',
                '-sn',
                '-dn',
                '-map_metadata', '-1',
                '-map_chapters', '-1',

                '-c:v', 'libx264',
                '-preset', 'veryfast',
                '-crf', '22',
                '-pix_fmt', 'yuv420p',
                '-threads', '2',

                // H.264/yuv420p requiere dimensiones pares.
                '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',

                '-force_key_frames', 'expr:gte(t,n_forced*6)',
                '-sc_threshold', '0',

                '-f', 'hls',
                '-hls_time', '6',
                '-hls_list_size', '0',
                '-hls_playlist_type', 'vod',
                '-hls_segment_type', 'mpegts',
                '-hls_flags', 'independent_segments+temp_file',
                '-hls_segment_filename',
                $outputDirectory.'/segment_%06d.ts',
                $playlist,
            ],
            $outputDirectory,
            $heartbeat,
            21_600
        );

        return $playlist;
    }

    public function prepareAudio(
        string $extractedPath,
        string $outputDirectory,
        callable $heartbeat,
    ): string {

        $outputDirectory = $this->requireEmptyOutputDirectory($outputDirectory);

        $playlist = $outputDirectory.'/index.m3u8';

        $this->runner->run(
            [
                ...$this->baseCommand(),
                '-copyts',
                '-protocol_whitelist', 'file',
                '-i', $extractedPath,
                '-map', '0:a:0',
                '-vn',
                '-sn',
                '-dn',
                '-map_metadata', '-1',
                '-map_chapters', '-1',
                '-c:a', 'aac',
                '-b:a', '160k',
                '-ac', '2',
                '-ar', '48000',

                // Completar el inicio si el audio comienza después del cero.
                '-af', 'aresample=async=1:first_pts=0',

                '-f', 'hls',
                '-hls_time', '6',
                '-hls_list_size', '0',
                '-hls_playlist_type', 'vod',
                '-hls_segment_type', 'mpegts',
                '-hls_flags', 'temp_file',
                '-hls_segment_filename',
                $outputDirectory.'/segment_%06d.ts',
                $playlist,
            ],
            $outputDirectory,
            $heartbeat,
            7200
        );

        return $playlist;
    }

    public function prepareEmbeddedSubtitle(
        string $originalPath,
        int $streamIndex,
        string $codec,
        string $outputDirectory,
        callable $heartbeat,
    ): string {
        $this->assertIndex($streamIndex);

        if (!in_array(
            $codec,
            ['subrip', 'ass', 'ssa', 'webvtt', 'mov_text', 'text'],
            true
        )) {
            throw new \DomainException(
                'media.subtitle_codec_unsupported'
            );
        }
        
        $outputDirectory = $this->requireEmptyOutputDirectory($outputDirectory);

        $output = $outputDirectory.'/track.vtt';

        $this->runner->run(
            [
                ...$this->baseCommand(),
                '-copyts',
                '-start_at_zero',
                '-protocol_whitelist', 'file',
                '-i', $originalPath,
                '-map', '0:'.$streamIndex,
                '-vn',
                '-an',
                '-dn',
                '-map_metadata', '-1',
                '-c:s', 'webvtt',
                '-f', 'webvtt',
                $output,
            ],
            $outputDirectory,
            $heartbeat,
            1800
        );

        return $output;
    }

    public function prepareExternalSubtitle(
        string $originalPath,
        string $codec,
        string $outputDirectory,
        callable $heartbeat,
    ): string {
        $format = match ($codec) {
            'subrip' => 'srt',
            'webvtt' => 'webvtt',
            default => throw new \DomainException(
                'media.subtitle_codec_unsupported'
            ),
        };

        $outputDirectory = $this->requireEmptyOutputDirectory($outputDirectory);

        $output = $outputDirectory.'/track.vtt';

        $this->runner->run(
            [
                ...$this->baseCommand(),
                '-protocol_whitelist', 'file',
                '-f', $format,
                '-i', $originalPath,
                '-map', '0:s:0',
                '-vn',
                '-an',
                '-dn',
                '-map_metadata', '-1',
                '-c:s', 'webvtt',
                '-f', 'webvtt',
                $output,
            ],
            $outputDirectory,
            $heartbeat,
            300
        );

        return $output;
    }

    private function baseCommand(): array
    {
        return [
            $this->binary,
            '-hide_banner',
            '-nostdin',
            '-nostats',
            '-progress', 'pipe:1',
            '-stats_period', '5',
            '-loglevel', 'error',
            '-xerror',
            '-n',
        ];
    }

    private function assertIndex(int $index): void
    {
        if ($index < 0) {
            throw new \InvalidArgumentException(
                'Invalid stream index.'
            );
        }
    }

    /**
     * Cada operación debe recibir un directorio exclusivo para ese intento
     * Tambíen rechazamos archivos ocultos, temporales y enlaces simbolicos
     */
    private function requireEmptyOutputDirectory(string $directory): string {
        
        if(is_link($directory)){
            throw new \RuntimeException('media.invalid_output_directory');
        }

        $resolved = realpath($directory);

        if($resolved === false || 
           !is_dir($resolved) || 
           !is_writable($resolved)
        ){
            throw new \RuntimeException('media.invalid_output_directory');
        }

        $iterator = new \FilesystemIterator($resolved, \FilesystemIterator::SKIP_DOTS);

        if($iterator->valid()){
            throw new MediaOutputAlreadyExistsException();
        }

        return $resolved;
    }
}