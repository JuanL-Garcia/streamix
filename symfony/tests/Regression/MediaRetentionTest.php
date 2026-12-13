<?php

declare(strict_types=1);

namespace App\Tests\Regression;

use App\Command\PruneMediaStorageCommand;
use App\Service\{MediaPlaybackStorage, MediaStorageRetention};
use App\Tests\Support\{StreamingTestCase, StreamingFixtures, TemporaryMedia};
use Psr\Log\NullLogger;
use Symfony\Component\Console\Tester\CommandTester;

final class MediaRetentionTest extends StreamingTestCase
{
    private TemporaryMedia $media;
    private MediaPlaybackStorage $storage;
    private MediaStorageRetention $retention;
    private array $video;
    private array $source;

    protected function setUp(): void
    {
        parent::setUp();
        $this->media = new TemporaryMedia(getenv('STREAMIX_TEST_MEDIA_PARENT') ?: null);
        $root = $this->media->root;
        $this->storage = new MediaPlaybackStorage($root.'/work', $root.'/playback', $root.'/originals');
        $this->retention = new MediaStorageRetention($this->db, $this->storage, new NullLogger());
        $this->video = $this->fixtures->video();
        $this->source = $this->fixtures->source($this->video, ready: false);
    }

    protected function tearDown(): void
    {
        try { if (isset($this->media)) $this->media->cleanup(); }
        finally { parent::tearDown(); }
    }

    private function job(string $stage, string $status, array $input = [], ?int $track = null, int $ageHours = 0): string
    {
        $id = StreamingFixtures::uuid();
        $this->db->insert('media_job', [
            'public_id' => $id, 'video_public_id' => $this->video['publicId'], 'source_public_id' => $this->source['publicId'],
            'track_id' => $track, 'stage' => $stage, 'status' => $status,
            'input_metadata' => json_encode(['generation' => 'test', ...$input]),
            'deduplication_key' => $id, 'attempts' => 1, 'created_at' => date('Y-m-d H:i:s'), 'updated_at' => date('Y-m-d H:i:s'),
        ]);
        if (in_array($status, ['succeeded', 'failed', 'cancelled'], true)) {
            $this->db->executeStatement('UPDATE media_job SET finished_at = TIMESTAMPADD(HOUR, ?, CURRENT_TIMESTAMP) WHERE public_id = ?', [-$ageHours, $id]);
        }
        return $id;
    }

    private function fixtureOutput(string $root, string $job, string $operation = 'video'): string
    {
        $key = $this->source['publicId'].'/'.$job.'/'.StreamingFixtures::uuid().'/'.$operation;
        mkdir($this->media->root.'/'.$root.'/'.$key, 0700, true);
        file_put_contents($this->media->root.'/'.$root.'/'.$key.'/file.bin', 'fixture');
        return $key.'/file.bin';
    }

    private function sweep(bool $dryRun = false): array { return $this->retention->cleanSource($this->source['publicId'], dryRun: $dryRun); }
    private function exists(string $job): bool { return (bool) $this->db->fetchOne('SELECT 1 FROM media_job WHERE public_id = ?', [$job]); }

    public function testSuccessFreesWorkOnlyAndDryRunIsNonDestructive(): void
    {
        $job = $this->job('prepare_video', 'succeeded');
        $work = $this->fixtureOutput('work', $job);
        $playback = $this->fixtureOutput('playback', $job);
        $this->db->update('video_source', ['playback_storage_key' => $playback], ['id' => $this->source['id']]);
        mkdir($this->media->root.'/originals/'.$this->source['publicId']);
        $original = $this->media->root.'/originals/'.$this->source['publicId'].'/original';
        file_put_contents($original, 'original');
        self::assertSame(7, $this->sweep(true)['workBytes']);
        self::assertFileExists($this->media->root.'/work/'.$work);
        self::assertTrue($this->exists($job));
        self::assertSame(7, $this->sweep()['workBytes']);
        self::assertFileDoesNotExist($this->media->root.'/work/'.$work);
        self::assertFileExists($this->media->root.'/playback/'.$playback);
        self::assertSame('original', file_get_contents($original));
        self::assertTrue($this->exists($job));
        self::assertSame(0, $this->sweep()['workBytes']);
        self::assertFileExists($this->media->root.'/work/.locks/'.$this->source['publicId'].'.lock');
    }

    public function testAudioInputSurvivesPendingAndRetryableFailuresUntilConsumerCompletes(): void
    {
        $extract = $this->job('extract_audio', 'succeeded');
        $key = $this->fixtureOutput('work', $extract, 'extract-audio');
        $audio = $this->job('prepare_audio', 'pending', ['extractedStorageKey' => $key]);
        $this->sweep();
        self::assertFileExists($this->media->root.'/work/'.$key);
        foreach (['retry', 'failed'] as $status) {
            $this->db->update('media_job', ['status' => $status], ['public_id' => $audio]);
            $this->sweep();
            self::assertFileExists($this->media->root.'/work/'.$key);
        }
        $this->db->update('media_job', ['status' => 'succeeded'], ['public_id' => $audio]);
        $this->sweep();
        self::assertFileDoesNotExist($this->media->root.'/work/'.$key);
        self::assertTrue($this->exists($extract));
    }

    public function testExpiredFailureRemovesWorkUnpublishedOutputAndRecordTogether(): void
    {
        $extract = $this->job('extract_audio', 'succeeded');
        $extracted = $this->fixtureOutput('work', $extract, 'extract-audio');
        $failed = $this->job('prepare_audio', 'failed', ['extractedStorageKey' => $extracted], ageHours: 25);
        $work = $this->fixtureOutput('work', $failed, 'audio');
        $output = $this->fixtureOutput('playback', $failed, 'audio');
        $this->sweep(true);
        self::assertTrue($this->exists($failed));
        self::assertFileExists($this->media->root.'/work/'.$work);
        $result = $this->sweep();
        self::assertSame(1, $result['failedJobs']);
        self::assertSame(14, $result['workBytes']);
        self::assertSame(7, $result['outputBytes']);
        self::assertFalse($this->exists($failed));
        self::assertFileDoesNotExist($this->media->root.'/playback/'.$output);
        self::assertFileDoesNotExist($this->media->root.'/work/'.$extracted);
        self::assertSame(0, $this->sweep()['failedJobs']);
    }

    public function testRecentFailedPendingRetryAndCleanupJobsAreNeverPurged(): void
    {
        foreach ([['prepare_video','failed',23], ['prepare_audio','pending',48], ['prepare_subtitle','retry',48], ['cleanup_source','failed',48]] as [$stage,$status,$age]) {
            $id = $this->job($stage, $status, ageHours: $age);
            $key = $this->fixtureOutput('work', $id);
            $this->sweep();
            self::assertTrue($this->exists($id));
            self::assertFileExists($this->media->root.'/work/'.$key);
        }
    }

    public function testRunningJobEvenWithExpiredLeasePreventsCleanup(): void
    {
        $done = $this->job('prepare_video', 'succeeded');
        $key = $this->fixtureOutput('work', $done);
        $running = $this->job('prepare_audio', 'running');
        $this->db->executeStatement('UPDATE media_job SET locked_until = DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 HOUR) WHERE public_id = ?', [$running]);
        self::assertTrue($this->sweep()['busy']);
        self::assertFileExists($this->media->root.'/work/'.$key);
    }

    public function testQueuedWorkPreventsTheSweepFromBlockingItsWorker(): void
    {
        $done = $this->job('prepare_video', 'succeeded');
        $key = $this->fixtureOutput('work', $done);
        $this->job('prepare_audio', 'pending');
        self::assertTrue($this->sweep()['busy']);
        self::assertFileExists($this->media->root.'/work/'.$key);
    }

    public function testActualWorkerLockPreventsCleanupEvenIfItsDatabaseClaimIsLost(): void
    {
        $job = $this->job('prepare_video', 'succeeded');
        $key = $this->fixtureOutput('work', $job);
        $this->storage->withSourceLock($this->source['publicId'], false, function () use ($key): void {
            self::assertTrue($this->sweep()['busy']);
            self::assertFileExists($this->media->root.'/work/'.$key);
        });
        $this->sweep();
        self::assertFileDoesNotExist($this->media->root.'/work/'.$key);
    }

    public function testPublishedTrackProtectsAFailedJobsFilesAndRecord(): void
    {
        $failed = $this->job('prepare_subtitle', 'failed', ageHours: 25);
        $output = $this->fixtureOutput('playback', $failed, 'subtitle');
        $work = $this->fixtureOutput('work', $failed, 'subtitle');
        $track = $this->fixtures->track($this->video, $this->source, 'subtitle', 2);
        $this->db->update('video_track', ['playback_storage_key' => $output], ['id' => $track]);
        self::assertSame(0, $this->sweep()['failedJobs']);
        self::assertTrue($this->exists($failed));
        self::assertFileExists($this->media->root.'/work/'.$work);
        self::assertFileExists($this->media->root.'/playback/'.$output);
    }

    public function testSymlinkFailureKeepsTheRecordAndNeverTouchesItsTarget(): void
    {
        $failed = $this->job('prepare_video', 'failed', ageHours: 25);
        $key = $this->fixtureOutput('work', $failed);
        $target = $this->media->root.'/originals/keep.bin';
        file_put_contents($target, 'keep');
        symlink($target, dirname($this->media->root.'/work/'.$key).'/unsafe');
        try { $this->sweep(); self::fail('Unsafe subtree accepted'); }
        catch (\RuntimeException $e) { self::assertSame('media.invalid_cleanup_path', $e->getMessage()); }
        self::assertSame('keep', file_get_contents($target));
        self::assertTrue($this->exists($failed));
        self::assertFileExists($this->media->root.'/work/'.$key);
        unlink(dirname($this->media->root.'/work/'.$key).'/unsafe');
        self::assertSame(1, $this->sweep()['failedJobs']);
    }

    public function testDirectorySnapshotCountsAndRemovesAllFiles(): void
    {
        $job = $this->job('prepare_video', 'succeeded');
        $key = $this->fixtureOutput('work', $job);
        $path = dirname($this->media->root.'/work/'.$key);
        for ($i = 0; $i < 300; ++$i) file_put_contents($path.'/segment_'.$i.'.ts', 'synthetic');
        self::assertSame(2707, $this->sweep()['workBytes']);
        self::assertDirectoryDoesNotExist($path);
        self::assertSame(0, $this->sweep()['workBytes']);
    }

    public function testOverlappingRootsAreRejected(): void
    {
        $job = $this->job('prepare_video', 'succeeded');
        $key = $this->fixtureOutput('work', $job);
        $bad = new MediaPlaybackStorage($this->media->root.'/work', $this->media->root.'/work', $this->media->root.'/originals');
        try { $bad->purgeJobWork($this->source['publicId'], $job); self::fail('Overlapping roots accepted'); }
        catch (\RuntimeException $e) { self::assertSame('media.overlapping_storage_roots', $e->getMessage()); }
        self::assertFileExists($this->media->root.'/work/'.$key);
    }

    public function testImmediateCleanupNeverPurgesFailuresAndCommandHasDryRun(): void
    {
        $failed = $this->job('prepare_video', 'failed', ageHours: 25);
        $key = $this->fixtureOutput('work', $failed);
        $this->retention->cleanSource($this->source['publicId'], includeFailures: false);
        self::assertTrue($this->exists($failed));
        $tester = new CommandTester(new PruneMediaStorageCommand($this->retention, new NullLogger()));
        // Scope the command to this source by using candidates in a separate assertion; the real
        // command is exercised in dry-run only so it cannot mutate any other test fixtures.
        self::assertContains($this->source['publicId'], $this->retention->candidates());
        self::assertSame(0, $tester->execute(['--dry-run' => true]));
        self::assertStringContainsString('DRY-RUN', $tester->getDisplay());
        $this->retention->releaseConnection();
        self::assertContains($this->source['publicId'], $this->retention->candidates(), 'The next daily sweep must reconnect after an idle interval.');
        self::assertTrue($this->exists($failed));
        self::assertFileExists($this->media->root.'/work/'.$key);
    }
}
