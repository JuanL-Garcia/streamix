<?php
declare(strict_types=1);

namespace App\Tests\Regression;

use App\Message\{CleanupVideoSource, ExtractVideoSource, PrepareVideoSource, PrepareVideoTrack};
use App\MessageHandler\MediaJobHandler;
use App\Service\{FfmpegService, HlsOutputInspector, MediaJobCoordinator, MediaJobPlanner, MediaJobProcessor, MediaJobPublication, MediaJobWriter, MediaOutputVerifier, MediaPlaybackStorage, MediaProcessRunner, MediaWorkStorage, OutboxWriter, VideoSourceRetirement, VideoSourceStorage};
use App\Tests\Support\{StreamingTestCase, TemporaryMedia};
use Psr\Log\NullLogger;
use Symfony\Component\Process\Process;

final class MediaPipelineRegressionTest extends StreamingTestCase
{
    private TemporaryMedia $media;

    protected function tearDown(): void
    {
        try { if (isset($this->media)) { $this->media->cleanup(); } }
        finally { parent::tearDown(); }
    }

    public function testRealDualAudioProcessingDuplicateMessagesAndRetirement(): void
    {
        $this->media = new TemporaryMedia();
        $root = $this->media->root;
        $video = $this->fixtures->video();
        $source = $this->fixtures->source($video, ready: false);
        $audioIds = [
            $this->fixtures->track($video, $source, 'audio', 1),
            $this->fixtures->track($video, $source, 'audio', 2),
        ];
        $subtitleId = $this->fixtures->track($video, $source, 'subtitle', 3);
        $this->db->update('video_track', ['processing_status' => 'pending',
            'playback_storage_key' => null, 'codec' => 'dvd_subtitle'], ['id' => $subtitleId]);
        foreach ($audioIds as $id) { $this->db->update('video_track', ['processing_status' => 'pending', 'playback_storage_key' => null], ['id' => $id]); }
        $this->db->update('video_source', ['duration_seconds' => 2], ['id' => $source['id']]);
        mkdir($root.'/originals/'.$source['publicId'], 0700);
        $original = $root.'/originals/'.$source['publicId'].'/original';
        // Dos segundos sintéticos: no usar ni convertir películas de desarrollo.
        (new Process([
            '/usr/bin/ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin',
            '-f', 'lavfi', '-i', 'color=c=blue:s=160x90:r=25:d=2',
            '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
            '-f', 'lavfi', '-i', 'sine=frequency=880:duration=2',
            '-map', '0:v:0', '-map', '1:a:0', '-map', '2:a:0',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '1', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=spa',
            '-t', '2', '-f', 'mp4', $original,
        ], null, null, null, 30))->mustRun();

        $logger = new NullLogger();
        $runner = new MediaProcessRunner();
        $originals = new VideoSourceStorage($root.'/originals', $logger);
        $thumbnails = new \App\Service\VideoThumbnail($this->db, $originals, $runner,
            '/usr/bin/ffmpeg', $root.'/thumbnails', 'http://localhost');
        $verifier = new MediaOutputVerifier($runner, '/usr/bin/ffmpeg', '/usr/bin/ffprobe');
        $storage = new MediaPlaybackStorage($root.'/work', $root.'/playback', $root.'/originals');
        $processor = new MediaJobProcessor(new FfmpegService($runner, '/usr/bin/ffmpeg'), $verifier,
            new MediaWorkStorage($root.'/work'), $storage, $originals,
            new HlsOutputInspector($verifier, $runner, $originals, '/usr/bin/ffprobe'), $thumbnails);
        $outbox = new OutboxWriter($this->db);
        $writer = new MediaJobWriter($this->db, $outbox);
        $progressCache = new \Symfony\Component\Cache\Adapter\ArrayAdapter();
        $progressStore = new \App\Service\MediaProgressStore($progressCache);
        $handler = new MediaJobHandler($this->db, new MediaJobCoordinator($this->db, $writer), $processor,
            new MediaJobPublication($writer, $outbox), $storage, $logger, $progressStore,
            new \App\Service\MediaStorageRetention($this->db, $storage, $logger));
        (new MediaJobPlanner($this->db, $writer))->scheduleSource($source['publicId']);

        // También ejecuta los prepare_audio creados por las extracciones.
        for ($round = 0; $round < 3; ++$round) {
            $jobs = $this->db->fetchAllAssociative("SELECT public_id, stage FROM media_job WHERE source_public_id = ? AND status = 'pending' ORDER BY id", [$source['publicId']]);
            foreach ($jobs as $job) {
                match ($job['stage']) {
                    'prepare_video' => $handler->video(new PrepareVideoSource($job['public_id'])),
                    'extract_audio' => $handler->extract(new ExtractVideoSource($job['public_id'])),
                    'prepare_audio', 'prepare_subtitle' => $handler->track(new PrepareVideoTrack($job['public_id'])),
                };
                self::assertSame('succeeded', $this->db->fetchOne('SELECT status FROM media_job WHERE public_id = ?', [$job['public_id']]), $job['stage'].' must finish successfully');
            }
        }
        self::assertDirectoryDoesNotExist($root.'/work/'.$source['publicId'], 'Completed work and consumed extracted audio must be removed.');
        self::assertFileExists($original, 'Retention must preserve the original.');
        self::assertSame(6, (int) $this->db->fetchOne("SELECT COUNT(*) FROM media_job WHERE source_public_id = ? AND status = 'succeeded'", [$source['publicId']]));
        self::assertSame('missing', $this->db->fetchOne('SELECT processing_status FROM video_track WHERE id = ?', [$subtitleId]));
        self::assertSame('media.subtitle_codec_unsupported', $this->db->fetchOne('SELECT processing_error FROM video_track WHERE id = ?', [$subtitleId]));
        self::assertSame('media.subtitle_codec_unsupported', $this->db->fetchOne("SELECT JSON_UNQUOTE(JSON_EXTRACT(output_metadata, '$.warningCode')) FROM media_job WHERE track_id = ?", [$subtitleId]));
        self::assertFileExists($root.'/thumbnails/'.$source['publicId'].'.jpg');
        self::assertSame(480, getimagesize($root.'/thumbnails/'.$source['publicId'].'.jpg')[0]);
        $thumbnailPath = $root.'/thumbnails/'.$source['publicId'].'.jpg';
        $imageHash = hash_file('sha256', $thumbnailPath);
        $thumbnails->generate($source['publicId'], static fn () => null);
        self::assertSame($imageHash, hash_file('sha256', $thumbnailPath));
        self::assertStringEndsWith('/uploads/thumbnails/'.$source['publicId'].'.jpg',
            $this->db->fetchOne('SELECT thumbnail FROM video WHERE id = ?', [$video['id']]));
        $keys = $this->db->fetchFirstColumn("SELECT playback_storage_key FROM video_track WHERE source_id = ? AND type = 'audio' ORDER BY id", [$source['id']]);
        self::assertCount(2, $keys);
        foreach ($keys as $key) { self::assertFileExists($root.'/playback/'.$key); }
        self::assertNotEmpty($progressCache->getValues(), 'El worker debe capturar progreso del FFmpeg real.');
        self::assertSame($source['id'], (int) $this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$video['id']]));
        $snapshot = $this->db->fetchAllAssociative('SELECT * FROM media_job WHERE source_public_id = ? ORDER BY id', [$source['publicId']]);
        foreach ($snapshot as $job) {
            match ($job['stage']) {
                'prepare_video' => $handler->video(new PrepareVideoSource($job['public_id'])),
                'extract_audio' => $handler->extract(new ExtractVideoSource($job['public_id'])),
                'prepare_audio', 'prepare_subtitle' => $handler->track(new PrepareVideoTrack($job['public_id'])),
            };
        }
        self::assertSame($snapshot, $this->db->fetchAllAssociative('SELECT * FROM media_job WHERE source_public_id = ? ORDER BY id', [$source['publicId']]));

        $cleanup = (new VideoSourceRetirement($this->db, $writer))->retire($source['publicId']);
        self::assertIsString($cleanup);
        self::assertNull($this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$video['id']]));
        self::assertFileExists($original, 'Retirement schedules cleanup, it must not delete files inline.');
        $handler->cleanup(new CleanupVideoSource($cleanup));
        $handler->cleanup(new CleanupVideoSource($cleanup));
        self::assertSame('succeeded', $this->db->fetchOne('SELECT status FROM media_job WHERE public_id = ?', [$cleanup]));
        self::assertFileDoesNotExist($original);
        self::assertDirectoryDoesNotExist($root.'/playback/'.$source['publicId']);
        foreach ($audioIds as $id) {
            self::assertSame('retired', $this->db->fetchOne('SELECT processing_status FROM video_track WHERE id = ?', [$id]));
            self::assertNull($this->db->fetchOne('SELECT playback_storage_key FROM video_track WHERE id = ?', [$id]));
        }
    }
}
