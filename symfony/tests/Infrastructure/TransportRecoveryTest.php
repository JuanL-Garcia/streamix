<?php
declare(strict_types=1);

namespace App\Tests\Infrastructure;

use App\Message\ProbeVideoSource;
use App\Service\{OutboxDispatcher, OutboxWriter};
use App\Tests\Support\{StreamingFixtures, StreamingTestCase};
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\HttpClient;
use Symfony\Component\Mercure\{Hub, HubInterface, Update};
use Symfony\Component\Mercure\Jwt\{LcobucciFactory, StaticTokenProvider};
use Symfony\Component\Messenger\Bridge\Redis\Transport\RedisTransportFactory;
use Symfony\Component\Messenger\Envelope;
use Symfony\Component\Messenger\Transport\Sender\SenderInterface;
use Symfony\Component\Messenger\Transport\Serialization\PhpSerializer;

final class TransportRecoveryTest extends StreamingTestCase
{
    private array $events = [];
    private const SECRET = 'regression-only-mercure-key-at-least-32-characters';

    protected function setUp(): void
    {
        if (getenv('REGRESSION_INFRASTRUCTURE') !== '1') {
            self::markTestSkipped('Requires compose.regression.yaml; never uses development transports.');
        }
        parent::setUp();
        self::assertSame('mysql', $this->db->getParams()['host'] ?? null);
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM outbox_event'), 'Use the dedicated DB without workers.');
    }

    protected function tearDown(): void
    {
        try {
            if (isset($this->db)) {
                foreach ($this->events as $id) { $this->db->delete('outbox_event', ['public_id' => $id]); }
            }
        } finally { parent::tearDown(); }
    }

    public function testRedisConnectionFailureThenRealDelivery(): void
    {
        $source = StreamingFixtures::uuid();
        $id = $this->enqueue('video_source.probe_requested', 'messenger', $source, ['sourcePublicId' => $source]);
        $stream = 'regression_'.bin2hex(random_bytes(10));
        $factory = new RedisTransportFactory();
        $options = ['auto_setup' => true, 'group' => 'regression', 'consumer' => 'reader', 'timeout' => 1, 'read_timeout' => 1];
        $healthy = $factory->createTransport('redis://redis:6379/'.$stream, $options, new PhpSerializer());
        $offline = true;
        $sender = $this->createMock(SenderInterface::class);
        $sender->expects(self::exactly(2))->method('send')->willReturnCallback(
            static function (Envelope $envelope) use (&$offline, $factory, $options, $healthy): Envelope {
                // Conexión rechazada REAL en este contenedor, sin parar Redis ajeno.
                $transport = $offline
                    ? $factory->createTransport('redis://127.0.0.1:1/unavailable', $options, new PhpSerializer())
                    : $healthy;
                return $transport->send($envelope);
            }
        );
        $hub = $this->createMock(HubInterface::class);
        $hub->expects(self::never())->method('publish');
        $dispatcher = $this->dispatcher($sender, $hub);
        try {
            self::assertSame('retry', $dispatcher->dispatchOne());
            $this->assertPending($id);
            $offline = false;
            $this->makeAvailable($id);
            self::assertSame('delivered', $dispatcher->dispatchOne());
            $received = iterator_to_array($healthy->get());
            self::assertCount(1, $received);
            $envelope = array_values($received)[0];
            self::assertInstanceOf(ProbeVideoSource::class, $envelope->getMessage());
            self::assertEquals(new ProbeVideoSource($source), $envelope->getMessage());
            $healthy->ack($envelope);
            self::assertSame('idle', $dispatcher->dispatchOne());
            self::assertCount(0, iterator_to_array($healthy->get()));
        } finally {
            $redis = new \Redis();
            $redis->connect('redis', 6379, 2);
            $redis->del($stream, $stream.'__queue');
            $redis->close();
        }
    }

    public function testMercureRecoveryAndPrivateSubscriberIsolation(): void
    {
        $user = random_int(100000, 1000000000);
        $topic = 'urn:user:'.$user.':playback';
        $id = $this->enqueue('playback.progress_updated', 'mercure', '456', [
            'userId' => $user, 'progressId' => 456,
            'state' => ['videoPublicId' => StreamingFixtures::uuid(), 'revision' => '1'],
        ], $topic);
        $factory = new LcobucciFactory(self::SECRET, jwtLifetime: 60);
        $publisher = new StaticTokenProvider($factory->create([], ['*']));
        $http = HttpClient::create(['timeout' => 3, 'max_duration' => 10]);
        $url = 'http://mercure/.well-known/mercure';
        $offline = true;
        $hub = $this->createMock(HubInterface::class);
        $hub->expects(self::exactly(2))->method('publish')->willReturnCallback(
            static function (Update $update) use (&$offline, $publisher, $http, $url): string {
                return (new Hub($offline ? 'http://127.0.0.1:1/.well-known/mercure' : $url,
                    $publisher, httpClient: $http))->publish($update);
            }
        );
        $sender = $this->createMock(SenderInterface::class);
        $sender->expects(self::never())->method('send');
        $dispatcher = $this->dispatcher($sender, $hub);
        self::assertSame('retry', $dispatcher->dispatchOne());
        $this->assertPending($id);

        $correct = $http->request('GET', $url.'?topic='.rawurlencode($topic), [
            'auth_bearer' => $factory->create([$topic], []), 'buffer' => false,
            'headers' => ['Accept' => 'text/event-stream'],
        ]);
        $wrong = $http->request('GET', $url.'?topic='.rawurlencode($topic), [
            'auth_bearer' => $factory->create(['urn:user:'.($user + 1).':playback'], []), 'buffer' => false,
            'headers' => ['Accept' => 'text/event-stream'],
        ]);
        try {
            self::assertSame(200, $correct->getStatusCode());
            // Mercure puede aceptar la conexión sin entregar eventos privados no autorizados.
            self::assertSame(200, $wrong->getStatusCode());
            $offline = false;
            $this->makeAvailable($id);
            self::assertSame('delivered', $dispatcher->dispatchOne());
            $ownerText = '';
            $otherText = '';
            foreach ($http->stream([$correct, $wrong], 2) as $response => $chunk) {
                if ($chunk->isTimeout()) { break; }
                if ($response === $correct) { $ownerText .= $chunk->getContent(); }
                else { $otherText .= $chunk->getContent(); }
            }
            self::assertStringContainsString($id, $ownerText, 'Authorized subscriber must receive the event.');
            self::assertStringNotContainsString($id, $otherText, 'Another subscriber must not receive the private event.');
            self::assertSame('idle', $dispatcher->dispatchOne());
        } finally {
            $correct->cancel();
            $wrong->cancel();
        }
        $anonymous = $http->request('GET', $url.'?topic='.rawurlencode($topic), ['buffer' => false]);
        try { self::assertSame(401, $anonymous->getStatusCode()); }
        finally { $anonymous->cancel(); }
    }

    private function dispatcher(SenderInterface $sender, HubInterface $hub): OutboxDispatcher
    {
        $process = $this->createMock(SenderInterface::class);
        $process->expects(self::never())->method('send');
        return new OutboxDispatcher($this->db, $sender, $hub, new NullLogger(), $process);
    }

    private function enqueue(string $type, string $destination, string $aggregate, array $payload, ?string $topic = null): string
    {
        $id = $this->db->transactional(fn() => (new OutboxWriter($this->db))->enqueue($type, $destination, $aggregate, $payload, $topic));
        $this->events[] = $id;
        return $id;
    }

    private function assertPending(string $id): void
    {
        $event = $this->db->fetchAssociative('SELECT status, attempts, processed_at, last_error FROM outbox_event WHERE public_id = ?', [$id]);
        self::assertSame('pending', $event['status']);
        self::assertSame(1, (int) $event['attempts']);
        self::assertNull($event['processed_at']);
        self::assertSame('outbox.delivery_failed', $event['last_error']);
    }

    private function makeAvailable(string $id): void
    {
        $this->db->executeStatement('UPDATE outbox_event SET available_at = CURRENT_TIMESTAMP WHERE public_id = ?', [$id]);
    }
}
