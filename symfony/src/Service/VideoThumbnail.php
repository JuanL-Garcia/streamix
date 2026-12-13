<?php
namespace App\Service;

use Doctrine\DBAL\Connection;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class VideoThumbnail
{
    public function __construct(
        private Connection $db,
        private VideoSourceStorage $originals,
        private MediaProcessRunner $runner,
        #[Autowire(env: 'FFMPEG_BINARY')] private string $ffmpeg,
        #[Autowire('%kernel.project_dir%/public/uploads/thumbnails')] private string $directory,
        #[Autowire('%app.public_url%')] private string $publicUrl,
    ) {}

    public function generate(string $sourcePublicId, callable $heartbeat): string
    {
        if (!preg_match('/\A[0-9a-f-]{36}\z/', $sourcePublicId)) throw new \InvalidArgumentException('Invalid source');
        $source = $this->db->fetchAssociative('SELECT storage_key, duration_seconds, probe_metadata FROM video_source WHERE public_id = ?', [$sourcePublicId]);
        if (!$source) throw new \RuntimeException('media.source_missing');
        if (!is_dir($this->directory) && !mkdir($this->directory, 0775, true) && !is_dir($this->directory)) {
            throw new \RuntimeException('media.thumbnail_directory');
        }
        $path = $this->directory.'/'.$sourcePublicId.'.jpg';
        if (!is_file($path)) {
            $input = $this->originals->resolveOriginalPath($source['storage_key']);
            $metadata = json_decode($source['probe_metadata'] ?? '{}', true);
            $map = '0:v:0';
            foreach ($metadata['streams'] ?? [] as $stream) {
                if (($stream['type'] ?? '') === 'video' && !($stream['attachedPicture'] ?? false)) {
                    $map = '0:'.(int) $stream['index']; break;
                }
            }
            $temporary = $this->directory.'/'.bin2hex(random_bytes(16)).'.jpg';
            try {
                $this->runner->run([$this->ffmpeg, '-hide_banner', '-nostdin', '-loglevel', 'error',
                    '-ss', (string) min(10, max(0, (float) $source['duration_seconds'] * 0.1)),
                    '-protocol_whitelist', 'file', '-i', $input, '-map', $map,
                    '-frames:v', '1', '-an', '-sn', '-vf', 'scale=480:-2', '-threads', '1',
                    '-q:v', '3', '-f', 'image2', '-y', $temporary], $this->directory, $heartbeat, 60);
                if (!is_file($temporary) || filesize($temporary) === 0 || @getimagesize($temporary) === false) {
                    throw new \RuntimeException('media.invalid_thumbnail');
                }
                chmod($temporary, 0644);
                if (!rename($temporary, $path)) throw new \RuntimeException('media.thumbnail_publish_failed');
            } finally {
                if (is_file($temporary)) unlink($temporary);
            }
        }
        return rtrim($this->publicUrl, '/').'/uploads/thumbnails/'.$sourcePublicId.'.jpg';
    }

    public function backfill(string $sourcePublicId): void
    {
        $url = $this->generate($sourcePublicId, static fn () => null);
        // No sustituir miniaturas de otra versión ni imágenes elegidas manualmente.
        $this->db->executeStatement('UPDATE video v JOIN video_source s ON s.video_id = v.id
            SET v.thumbnail = ? WHERE s.public_id = ? AND v.thumbnail IS NULL
            AND (v.current_source_id = s.id OR (v.current_source_id IS NULL AND
                s.version = (SELECT MAX(latest.version) FROM video_source latest WHERE latest.video_id = v.id)))', [$url, $sourcePublicId]);
    }
}
