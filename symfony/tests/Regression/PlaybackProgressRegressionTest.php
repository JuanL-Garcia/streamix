<?php
declare(strict_types=1);

namespace App\Tests\Regression;

use App\DTO\Playback\{CreatePlaybackSessionDTO, SavePlaybackProgressDTO};
use App\Entity\User;
use App\Exception\ApiException;
use App\Service\{OutboxWriter, PlaybackProgressService};
use App\Tests\Support\StreamingTestCase;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Symfony\Component\Process\Process;

final class PlaybackProgressRegressionTest extends StreamingTestCase
{
    private PlaybackProgressService $service;
    private User $user;
    private array $video;
    private array $source;

    protected function setUp(): void
    {
        parent::setUp();
        $this->service = new PlaybackProgressService($this->db, new OutboxWriter($this->db));
        $this->user = $this->fixtures->user();
        $this->video = $this->fixtures->video();
        $this->source = $this->fixtures->source($this->video);
    }

    public function testTwoSessionsAllowRewindAndRejectDuplicateSequences(): void
    {
        $a = $this->session('device-a');
        $b = $this->session('device-b');
        self::assertNotSame($a, $b);
        $first = $this->save($a, 1, 500);
        self::assertSame('1', $first['state']['revision']);
        $second = $this->save($b, 1, 30);
        self::assertTrue($second['applied']);
        self::assertSame(30, $second['state']['positionSeconds']);
        self::assertSame('2', $second['state']['revision']);
        $repeat = $this->save($a, 1, 599);
        self::assertFalse($repeat['applied']);
        self::assertSame('duplicate_sequence', $repeat['reason']);
        self::assertSame($second['state'], $repeat['state']);
        $third = $this->save($a, 3, 20);
        $stale = $this->save($a, 2, 550);
        self::assertSame('stale_sequence', $stale['reason']);
        self::assertSame($third['state'], $stale['state']);
        self::assertSame(3, $this->eventCount());
        $newSession = $this->service->createSession($this->user, CreatePlaybackSessionDTO::fromArray([
            'videoPublicId' => $this->video['publicId'], 'deviceId' => 'device-c',
        ]), false);
        self::assertSame($third['state'], $newSession['state']);
    }

    public function testPreferencesSurviveReconnectAndBelongToCurrentSource(): void
    {
        $audio = $this->fixtures->track($this->video, $this->source);
        $subtitle = $this->fixtures->track($this->video, $this->source, 'subtitle', 2);
        $session = $this->session('preferences');
        $saved = $this->save($session, 1, 120, [
            'audioTrackId' => $audio, 'subtitleTrackId' => $subtitle, 'subtitlesEnabled' => true,
        ]);
        self::assertSame(['audioTrackId' => $audio, 'subtitleTrackId' => $subtitle, 'subtitlesEnabled' => true], $saved['state']['preferences']);
        self::assertSame($saved['state'], $this->service->read($this->user, $this->video['publicId'], false));
        $disabled = $this->save($session, 2, 125, ['subtitleTrackId' => null, 'subtitlesEnabled' => false]);
        self::assertSame($audio, $disabled['state']['preferences']['audioTrackId']);
        self::assertFalse($disabled['state']['preferences']['subtitlesEnabled']);
        self::assertNull($disabled['state']['preferences']['subtitleTrackId']);

        $otherVideo = $this->fixtures->video();
        $otherSource = $this->fixtures->source($otherVideo);
        $otherTrack = $this->fixtures->track($otherVideo, $otherSource);
        $this->assertRejected(fn() => $this->save($session, 3, 130, ['audioTrackId' => $otherTrack]), 409);
        self::assertSame($disabled['state'], $this->service->read($this->user, $this->video['publicId'], false));

        $replacement = $this->fixtures->source($this->video, 2);
        $this->assertRejected(fn() => $this->save($session, 3, 130), 409);
        $state = $this->service->read($this->user, $this->video['publicId'], false);
        self::assertSame($replacement['publicId'], $state['sourcePublicId']);
        self::assertNull($state['preferences']['audioTrackId']);
        self::assertSame('2', $state['revision']);
    }

    public function testClosedSessionRejectsNewWritesButAcknowledgesFinalRetry(): void
    {
        $session = $this->session('closing');
        $closed = $this->save($session, 1, 600, ['completed' => true, 'endSession' => true]);
        self::assertTrue($closed['sessionEnded']);
        self::assertTrue($closed['state']['completed']);
        $retry = $this->save($session, 1, 600, ['completed' => true, 'endSession' => true]);
        self::assertFalse($retry['applied']);
        self::assertTrue($retry['sessionEnded']);
        $this->assertRejected(fn() => $this->save($session, 2, 10), 409);
        self::assertSame(1, $this->eventCount());
    }

    public function testOtherUserAndInvalidDurationCannotChangeProgress(): void
    {
        $session = $this->session('owner');
        $other = $this->fixtures->user();
        $this->assertRejected(fn() => $this->service->save($other, $session, $this->dto(1, 30), false), 404);
        $this->assertRejected(fn() => $this->save($session, 1, 601), 422);
        self::assertSame('0', $this->service->read($this->user, $this->video['publicId'], false)['revision']);
        self::assertSame(0, $this->eventCount());
    }

    public function testOutboxInsertFailureRollsBackPositionPreferencesAndSequence(): void
    {
        $session = $this->session('rollback');
        $before = $this->save($session, 1, 80, ['subtitlesEnabled' => false]);
        $progressId = (int) $this->db->fetchOne('SELECT id FROM progress WHERE user_id = ? AND video_id = ?', [$this->user->getId(), $this->video['id']]);
        // Fallo real del INSERT de outbox, sin triggers ni cambios de esquema.
        $this->db->transactional(fn() => (new OutboxWriter($this->db))->enqueue(
            'playback.progress_updated', 'mercure', (string) $progressId, [],
            'urn:user:'.$this->user->getId().':playback', 'progress:'.$progressId.':2'
        ));
        try {
            $this->save($session, 2, 400, ['subtitlesEnabled' => true]);
            self::fail('Expected outbox uniqueness failure.');
        } catch (UniqueConstraintViolationException) {
            self::assertSame($before['state'], $this->service->read($this->user, $this->video['publicId'], false));
            self::assertSame(1, (int) $this->db->fetchOne('SELECT last_sequence FROM playback_session WHERE public_id = ?', [$session]));
        }
        $this->db->delete('outbox_event', ['deduplication_key' => 'progress:'.$progressId.':2']);
        $retry = $this->save($session, 2, 40, ['subtitlesEnabled' => true]);
        self::assertTrue($retry['applied']);
        self::assertSame('2', $retry['state']['revision']);
        self::assertSame(2, $this->eventCount());
    }

    public function testConcurrentSavesSerializeWithoutLosingARevision(): void
    {
        $sessions = [$this->session('parallel-a'), $this->session('parallel-b')];
        $processes = [];
        $root = dirname(__DIR__, 2);
        $this->db->beginTransaction();
        try {
            $this->db->fetchOne('SELECT id FROM progress WHERE user_id = ? AND video_id = ? FOR UPDATE', [$this->user->getId(), $this->video['id']]);
            foreach ($sessions as $index => $session) {
                $process = new Process([PHP_BINARY, 'tests/Support/save-progress-worker.php'], $root, ['APP_ENV' => 'test']);
                $process->setInput(json_encode([
                    'userId' => $this->user->getId(), 'session' => $session,
                    'source' => $this->source['publicId'], 'position' => $index === 0 ? 500 : 30,
                ], JSON_THROW_ON_ERROR));
                $process->setTimeout(25);
                $process->start();
                $processes[] = $process;
            }
            $deadline = microtime(true) + 15;
            $connections = [];
            do {
                $connections = [];
                foreach ($processes as $process) {
                    self::assertTrue($process->isRunning(), $process->getErrorOutput());
                    if (preg_match('/READY:(\d+)/', $process->getOutput(), $matches)) {
                        $connections[] = (int) $matches[1];
                    }
                }
                $waiting = count($connections) === 2 ? (int) $this->db->fetchOne(
                    "SELECT COUNT(*) FROM information_schema.innodb_trx WHERE trx_state = 'LOCK WAIT' AND trx_mysql_thread_id IN (?, ?)", $connections
                ) : 0;
                if ($waiting === 2) { break; }
                usleep(50_000);
            } while (microtime(true) < $deadline);
            self::assertSame(2, $waiting, 'Both connections must actually wait on the locked progress row (requires PROCESS privilege).');
            $this->db->commit();
            $results = [];
            foreach ($processes as $process) {
                $process->wait();
                self::assertSame(0, $process->getExitCode(), $process->getErrorOutput());
                self::assertMatchesRegularExpression('/RESULT:(.+)/', $process->getOutput());
                preg_match('/RESULT:(.+)/', $process->getOutput(), $matches);
                $results[] = json_decode($matches[1], true, 512, JSON_THROW_ON_ERROR);
            }
            usort($results, static fn(array $a, array $b): int => (int) $a['state']['revision'] <=> (int) $b['state']['revision']);
            self::assertSame(['1', '2'], array_column(array_column($results, 'state'), 'revision'));
            self::assertTrue($results[0]['applied']);
            self::assertTrue($results[1]['applied']);
            self::assertSame($results[1]['state'], $this->service->read($this->user, $this->video['publicId'], false));
            self::assertSame(2, $this->eventCount());
            self::assertSame(1, (int) $this->db->fetchOne('SELECT COUNT(*) FROM progress WHERE user_id = ? AND video_id = ?', [$this->user->getId(), $this->video['id']]));
        } finally {
            if ($this->db->isTransactionActive()) { $this->db->rollBack(); }
            foreach ($processes as $process) { if ($process->isRunning()) { $process->stop(1); } }
        }
    }

    private function session(string $device): string
    {
        return $this->service->createSession($this->user, CreatePlaybackSessionDTO::fromArray([
            'videoPublicId' => $this->video['publicId'], 'deviceId' => $device,
        ]), false)['sessionPublicId'];
    }

    private function dto(int $sequence, int $position, array $extra = []): SavePlaybackProgressDTO
    {
        return SavePlaybackProgressDTO::fromArray(array_replace([
            'sourcePublicId' => $this->source['publicId'], 'sequence' => $sequence,
            'positionSeconds' => $position, 'completed' => false,
        ], $extra));
    }

    private function save(string $session, int $sequence, int $position, array $extra = []): array
    {
        return $this->service->save($this->user, $session, $this->dto($sequence, $position, $extra), false);
    }

    private function assertRejected(callable $operation, int $status): void
    {
        try { $operation(); self::fail('Expected rejection.'); }
        catch (ApiException $error) { self::assertSame($status, $error->getStatusCode()); }
    }

    private function eventCount(): int
    {
        return (int) $this->db->fetchOne('SELECT COUNT(*) FROM outbox_event WHERE topic = ?', ['urn:user:'.$this->user->getId().':playback']);
    }
}
