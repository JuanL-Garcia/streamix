<?php
declare(strict_types=1);

namespace App\Tests\Regression;

use App\Service\{MediaJobPlanner, MediaJobWriter, OutboxWriter, VideoSourceAnalysis, VideoTrackDefaults};
use App\Tests\Support\{StreamingFixtures, StreamingTestCase};

final class VideoSourceAnalysisRegressionTest extends StreamingTestCase
{
    private function analysis(): VideoSourceAnalysis
    {
        $outbox = new OutboxWriter($this->db);
        return new VideoSourceAnalysis($this->db, $outbox, new VideoTrackDefaults($this->db),
            new MediaJobPlanner($this->db, new MediaJobWriter($this->db, $outbox)));
    }

    private function claim(array $source): string
    {
        $token = StreamingFixtures::uuid();
        $this->db->executeStatement("UPDATE video_source SET status = 'probing', claim_token = ?, locked_until = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 120 SECOND) WHERE id = ?", [$token, $source['id']]);
        return $token;
    }

    private function metadata(): array
    {
        return ['schemaVersion' => 1, 'durationSeconds' => null, 'streams' => [
            ['index' => 0, 'type' => 'video', 'codec' => 'h264', 'attachedPicture' => false],
            ['index' => 1, 'type' => 'audio', 'codec' => 'aac', 'languageTag' => 'eng',
                'language' => 'eng', 'title' => 'Detected audio', 'default' => true, 'forced' => false],
        ]];
    }

    public function testRepeatedAnalysisKeepsTrackIdAndManualCorrections(): void
    {
        $video = $this->fixtures->video();
        $source = $this->fixtures->source($video, ready: false);
        $analysis = $this->analysis();
        $token = $this->claim($source);
        self::assertTrue($analysis->save($source['publicId'], $token, $this->metadata()));
        $track = $this->db->fetchAssociative('SELECT * FROM video_track WHERE source_id = ?', [$source['id']]);
        self::assertIsArray($track);
        self::assertFalse($analysis->save($source['publicId'], $token, $this->metadata()), 'Duplicate claim must not apply twice.');
        $this->db->update('video_track', ['label' => 'Reviewed', 'locale' => 'es',
            'metadata_overrides' => json_encode(['label' => true, 'locale' => true], JSON_THROW_ON_ERROR)], ['id' => $track['id']]);
        self::assertTrue($analysis->save($source['publicId'], $this->claim($source), $this->metadata()));
        $rows = $this->db->fetchAllAssociative('SELECT id, label, locale FROM video_track WHERE source_id = ?', [$source['id']]);
        self::assertCount(1, $rows);
        self::assertSame((int) $track['id'], (int) $rows[0]['id']);
        self::assertSame('Reviewed', $rows[0]['label']);
        self::assertSame('es', $rows[0]['locale']);
        self::assertSame(600.0, (float) $this->db->fetchOne('SELECT duration_seconds FROM video_source WHERE id = ?', [$source['id']]));
        self::assertSame(600, (int) $this->db->fetchOne('SELECT duration FROM video WHERE id = ?', [$video['id']]));
    }

    public function testSupersededAnalysisCannotCreateTracksOrJobs(): void
    {
        $video = $this->fixtures->video();
        $old = $this->fixtures->source($video, ready: false);
        $token = $this->claim($old);
        $new = $this->fixtures->source($video, 2);
        self::assertTrue($this->analysis()->save($old['publicId'], $token, $this->metadata()));
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM video_track WHERE source_id = ?', [$old['id']]));
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM media_job WHERE source_public_id = ?', [$old['publicId']]));
        self::assertSame($new['id'], (int) $this->db->fetchOne('SELECT current_source_id FROM video WHERE id = ?', [$video['id']]));
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM outbox_event WHERE aggregate_id = ?', [$old['publicId']]));
    }
}
