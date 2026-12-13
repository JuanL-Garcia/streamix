<?php
declare(strict_types=1);

namespace App\Tests\Regression;

use App\Exception\MediaClaimLostException;
use App\Service\{MediaJobCoordinator, MediaJobPlanner, MediaJobPublication, MediaJobWriter, OutboxWriter};
use App\Tests\Support\{StreamingFixtures, StreamingTestCase};
use Doctrine\DBAL\Connection;

final class MediaJobRegressionTest extends StreamingTestCase
{
    private MediaJobPlanner $planner;
    private MediaJobCoordinator $coordinator;
    private MediaJobPublication $publication;
    private array $video;
    private array $source;

    protected function setUp(): void
    {
        parent::setUp();
        $outbox = new OutboxWriter($this->db);
        $writer = new MediaJobWriter($this->db, $outbox);
        $this->planner = new MediaJobPlanner($this->db, $writer);
        $this->coordinator = new MediaJobCoordinator($this->db, $writer);
        $this->publication = new MediaJobPublication($writer, $outbox);
        $this->video = $this->fixtures->video();
        $this->source = $this->fixtures->source($this->video, ready: false);
    }

    public function testRepeatedPlanningAndDeliveryPublishOnce(): void
    {
        $first = $this->planner->scheduleSource($this->source['publicId']);
        self::assertSame($first, $this->planner->scheduleSource($this->source['publicId']));
        self::assertCount(1, $first);
        self::assertSame(1, $this->eventCount());
        $claim = $this->coordinator->claim($first[0], 'prepare_video');
        self::assertNotNull($claim);
        self::assertNull($this->coordinator->claim($first[0], 'prepare_video'));
        $this->coordinator->complete($claim, ['playbackStorageKey' => 'fixture/index.m3u8'], $this->publication->commit(...));
        self::assertNull($this->coordinator->claim($first[0], 'prepare_video'));
        self::assertSame('succeeded', $this->job($first[0])['status']);
        self::assertSame(2, $this->eventCount());
        self::assertSame($this->source['id'], (int) $this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$this->video['id']]));
    }

    public function testExpiredClaimIsRecoveredAndOldOwnerCannotComplete(): void
    {
        $job = $this->planner->scheduleSource($this->source['publicId'])[0];
        $old = $this->coordinator->claim($job, 'prepare_video');
        self::assertNotNull($old);
        self::assertFalse($this->coordinator->recoverExpired($job));
        $this->db->executeStatement('UPDATE media_job SET locked_until = DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 SECOND) WHERE public_id = ?', [$job]);
        self::assertTrue($this->coordinator->recoverExpired($job));
        self::assertFalse($this->coordinator->recoverExpired($job));
        self::assertSame('retry', $this->job($job)['status']);
        self::assertSame(2, $this->eventCount());
        self::assertNull($this->coordinator->claim($job, 'prepare_video'));
        $this->db->executeStatement('UPDATE media_job SET available_at = CURRENT_TIMESTAMP WHERE public_id = ?', [$job]);
        $fresh = $this->coordinator->claim($job, 'prepare_video');
        self::assertNotNull($fresh);
        self::assertNotSame($old->token, $fresh->token);
        try {
            $this->coordinator->complete($old, [], static function (): void { self::fail('Stale owner reached publication.'); });
            self::fail('Expected lost claim.');
        } catch (MediaClaimLostException) {
            self::assertSame($fresh->token, $this->job($job)['claim_token']);
        }
        $this->coordinator->complete($fresh, ['playbackStorageKey' => 'fixture/fresh.m3u8'], $this->publication->commit(...));
        self::assertSame(2, (int) $this->job(job: $job)['attempts']);
    }

    public function testOldSourceCannotReplaceNewOriginal(): void
    {
        $job = $this->planner->scheduleSource($this->source['publicId'])[0];
        $claim = $this->coordinator->claim($job, 'prepare_video');
        self::assertNotNull($claim);
        $replacement = $this->fixtures->source($this->video, version: 2, ready: true);
        $this->coordinator->complete($claim, ['playbackStorageKey' => 'fixture/old.m3u8'], $this->publication->commit(...));
        self::assertSame($replacement['id'], (int) $this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$this->video['id']]));
        self::assertSame('probed', $this->db->fetchOne('SELECT status FROM video_source WHERE id = ?', [$this->source['id']]));
        self::assertSame(1, $this->eventCount(), 'The old source must not emit playback_ready.');
    }

    public function testChangedGenerationInvalidatesRunningJob(): void
    {
        $job = $this->planner->scheduleSource($this->source['publicId'])[0];
        $claim = $this->coordinator->claim($job, 'prepare_video');
        self::assertNotNull($claim);
        $this->db->update('video_source', ['processing_generation' => StreamingFixtures::uuid()], ['id' => $this->source['id']]);
        $this->expectException(MediaClaimLostException::class);
        $this->coordinator->complete($claim, [], static function (): void { self::fail('Superseded generation was published.'); });
    }

    public function testPublicationFailureRollsBackOutputAndOutbox(): void
    {
        $job = $this->planner->scheduleSource($this->source['publicId'])[0];
        $claim = $this->coordinator->claim($job, 'prepare_video');
        self::assertNotNull($claim);
        try {
            $this->coordinator->complete($claim, ['playbackStorageKey' => 'fixture/rollback.m3u8'], function (Connection $db, $owned, array $output): void {
                $this->publication->commit($db, $owned, $output);
                throw new \RuntimeException('controlled-publication-failure');
            });
            self::fail('Expected rollback.');
        } catch (\RuntimeException $error) {
            self::assertSame('controlled-publication-failure', $error->getMessage());
        }
        self::assertNull($this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$this->video['id']]));
        self::assertNull($this->db->fetchOne('SELECT playback_storage_key FROM video_source WHERE id = ?', [$this->source['id']]));
        self::assertSame('running', $this->job($job)['status']);
        self::assertSame(1, $this->eventCount());
    }

    public function testAudioRequiresPreparationBeforeSourceBecomesReady(): void
    {
        $track = $this->fixtures->track($this->video, $this->source);
        $this->db->update('video_track', ['processing_status' => 'pending', 'playback_storage_key' => null], ['id' => $track]);
        $jobs = $this->planner->scheduleSource($this->source['publicId']);
        self::assertCount(2, $jobs);
        $video = $this->coordinator->claim($jobs[0], 'prepare_video');
        self::assertNotNull($video);
        $this->coordinator->complete($video, ['playbackStorageKey' => 'fixture/video.m3u8'], $this->publication->commit(...));
        self::assertNull($this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$this->video['id']]));
        $audio = $this->coordinator->claim($jobs[1], 'extract_audio');
        self::assertNotNull($audio);
        $this->coordinator->complete($audio, ['extractedStorageKey' => 'fixture/audio.mka'], $this->publication->commit(...));
        self::assertSame('pending', $this->db->fetchOne('SELECT processing_status FROM video_track WHERE id = ?', [$track]));
        $prepare = $this->db->fetchOne("SELECT public_id FROM media_job WHERE source_public_id = ? AND stage = 'prepare_audio'", [$this->source['publicId']]);
        self::assertIsString($prepare);
        $claim = $this->coordinator->claim($prepare, 'prepare_audio');
        self::assertNotNull($claim);
        $this->coordinator->complete($claim, ['playbackStorageKey' => 'fixture/audio.m3u8'], $this->publication->commit(...));
        self::assertSame('ready', $this->db->fetchOne('SELECT processing_status FROM video_track WHERE id = ?', [$track]));
        self::assertSame($this->source['id'], (int) $this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$this->video['id']]));
    }

    private function job(string $job): array
    {
        $row = $this->db->fetchAssociative('SELECT * FROM media_job WHERE public_id = ?', [$job]);
        self::assertIsArray($row);
        return $row;
    }

    private function eventCount(): int
    {
        return (int) $this->db->fetchOne('SELECT COUNT(*) FROM outbox_event WHERE aggregate_id = ?', [$this->source['publicId']]);
    }
}
