<?php

declare(strict_types = 1);

namespace App\Tests\Integration;

use App\Service\OutboxDispatcher;
use App\Service\OutboxWriter;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Messenger\Envelope;
use Symfony\Component\Messenger\Transport\Sender\SenderInterface;

final class OutboxRegressionTest extends KernelTestCase
{
    private Connection $db;

    /** @var list<string> */
    private array $eventIds = [];

    protected function setUp(): void
    {
        parent::setUp();

        static::bootKernel();

        self::assertSame('test', static::$kernel->getEnvironment());

        $this->db = static::getContainer()
            ->get('doctrine')
            ->getConnection();

        self::assertStringEndsWith(
            '_test',
            (string) $this->db->fetchOne('SELECT DATABASE()'),
            'Estas pruebas requieren una base de datos de pruebas.'
        );

        /*
         * dispatchOne() reclama cualquier evento disponible.
         * Exigimos una tabla vacía para no procesar eventos ajenos.
         *
         * No borramos registros preexistentes automáticamente.
         */
        self::assertSame(
            0,
            (int) $this->db->fetchOne(
                'SELECT COUNT(*) FROM outbox_event'
            ),
            'outbox_event debe estar vacío antes de esta prueba.'
        );
    }

    protected function tearDown(): void
    {
        try {
            if (isset($this->db)) {
                while ($this->db->isTransactionActive()) {
                    $this->db->rollBack();
                }

                // Limpiar exclusivamente los eventos de este test.
                foreach ($this->eventIds as $publicId) {
                    $this->db->delete(
                        'outbox_event',
                        ['public_id' => $publicId]
                    );
                }
            }
        } finally {
            parent::tearDown();
        }
    }

    public function testWriterRequiresTransaction(): void
    {
        $writer = new OutboxWriter($this->db);

        $this->expectException(\LogicException::class);

        $writer->enqueue(
            eventType: 'video_source.probe_requested',
            destination: 'messenger',
            aggregateId: '1',
            payload: [
                'sourcePublicId' => $this->sourceId(),
            ]
        );
    }

    public function testRollbackRemovesEvent(): void
    {
        $writer = new OutboxWriter($this->db);

        $this->db->beginTransaction();

        $publicId = $writer->enqueue(
            eventType: 'video_source.probe_requested',
            destination: 'messenger',
            aggregateId: '1',
            payload: [
                'sourcePublicId' => $this->sourceId(),
            ]
        );

        $this->eventIds[] = $publicId;

        self::assertSame(
            1,
            (int) $this->db->fetchOne(
                'SELECT COUNT(*) FROM outbox_event
                 WHERE public_id = ?',
                [$publicId]
            )
        );

        $this->db->rollBack();

        self::assertSame(
            0,
            (int) $this->db->fetchOne(
                'SELECT COUNT(*) FROM outbox_event
                 WHERE public_id = ?',
                [$publicId]
            )
        );
    }

    public function testDispatcherRejectsAnOpenTransaction(): void
    {
        $sender = $this->createMock(SenderInterface::class);
        $sender->expects(self::never())->method('send');

        $hub = $this->createMock(HubInterface::class);
        $hub->expects(self::never())->method('publish');

        $dispatcher = $this->dispatcher($sender, $hub);

        $this->db->beginTransaction();

        try {
            $this->expectException(\LogicException::class);

            $dispatcher->dispatchOne();
        } finally {
            $this->db->rollBack();
        }
    }

    public static function destinations(): iterable
    {
        yield 'Messenger' => ['messenger'];
        yield 'Mercure' => ['mercure'];
    }

    #[DataProvider('destinations')]
    public function testDeliveryFailureCanRecover(
        string $destination
    ): void {
        $publicId = $this->enqueue($destination);
        $calls = 0;

        $sender = $this->createMock(SenderInterface::class);
        $hub = $this->createMock(HubInterface::class);

        if ($destination === 'messenger') {
            $hub->expects(self::never())->method('publish');

            $sender
                ->expects(self::exactly(2))
                ->method('send')
                ->willReturnCallback(
                    function (Envelope $envelope) use (&$calls): Envelope {
                        ++$calls;

                        if ($calls === 1) {
                            throw new \RuntimeException(
                                'Simulated transport failure'
                            );
                        }

                        return $envelope;
                    }
                );
        } else {
            $sender->expects(self::never())->method('send');

            $hub
                ->expects(self::exactly(2))
                ->method('publish')
                ->willReturnCallback(
                    function (Update $update) use (&$calls): string {
                        ++$calls;

                        if ($calls === 1) {
                            throw new \RuntimeException(
                                'Simulated hub failure'
                            );
                        }

                        return 'accepted';
                    }
                );
        }

        $dispatcher = $this->dispatcher($sender, $hub);

        self::assertSame('retry', $dispatcher->dispatchOne());

        $failed = $this->event($publicId);

        self::assertSame('pending', $failed['status']);
        self::assertSame(1, (int) $failed['attempts']);
        self::assertSame(
            'outbox.delivery_failed',
            $failed['last_error']
        );
        self::assertNull($failed['processed_at']);
        self::assertNull($failed['claim_token']);
        self::assertNull($failed['locked_until']);

        self::assertSame(
            1,
            (int) $this->db->fetchOne(
                'SELECT available_at > CURRENT_TIMESTAMP
                 FROM outbox_event
                 WHERE public_id = ?',
                [$publicId]
            )
        );

        // El reintento todavía no debe ejecutarse.
        self::assertSame('idle', $dispatcher->dispatchOne());

        // Adelantar únicamente nuestro evento, sin esperar varios segundos.
        $this->makeAvailable($publicId);

        self::assertSame('delivered', $dispatcher->dispatchOne());

        $delivered = $this->event($publicId);

        self::assertSame('delivered', $delivered['status']);
        self::assertSame(2, (int) $delivered['attempts']);
        self::assertNotNull($delivered['processed_at']);
        self::assertNull($delivered['last_error']);
        self::assertNull($delivered['claim_token']);
        self::assertNull($delivered['locked_until']);

        // No volver a enviar un evento confirmado.
        self::assertSame('idle', $dispatcher->dispatchOne());
    }

    public function testPlaybackEventIsPrivate(): void
    {
        $publicId = $this->enqueue('mercure');

        $sender = $this->createMock(SenderInterface::class);
        $sender->expects(self::never())->method('send');

        $hub = $this->createMock(HubInterface::class);

        $hub
            ->expects(self::once())
            ->method('publish')
            ->willReturnCallback(
                function (Update $update) use ($publicId): string {
                    // El reclamo ya debe estar confirmado.
                    self::assertFalse(
                        $this->db->isTransactionActive()
                    );

                    self::assertTrue($update->isPrivate());
                    self::assertSame(
                        ['urn:user:123:playback'],
                        $update->getTopics()
                    );
                    self::assertSame(
                        'urn:uuid:'.$publicId,
                        $update->getId()
                    );

                    $payload = json_decode(
                        $update->getData(),
                        true,
                        512,
                        JSON_THROW_ON_ERROR
                    );

                    self::assertSame(
                        $publicId,
                        $payload['eventId']
                    );
                    self::assertSame(
                        'playback.progress_updated',
                        $payload['eventType']
                    );
                    self::assertSame(
                        '1',
                        $payload['data']['state']['revision']
                    );

                    return 'accepted';
                }
            );

        self::assertSame(
            'delivered',
            $this->dispatcher($sender, $hub)->dispatchOne()
        );
    }

    public function testWrongUserTopicIsRejectedWithoutDelivery(): void
    {
        $publicId = $this->enqueue('mercure');

        $this->db->update(
            'outbox_event',
            ['topic' => 'urn:user:999:playback'],
            ['public_id' => $publicId]
        );

        $sender = $this->createMock(SenderInterface::class);
        $sender->expects(self::never())->method('send');

        $hub = $this->createMock(HubInterface::class);
        $hub->expects(self::never())->method('publish');

        self::assertSame(
            'failed',
            $this->dispatcher($sender, $hub)->dispatchOne()
        );

        $event = $this->event($publicId);

        self::assertSame('failed', $event['status']);
        self::assertSame('outbox.invalid_event', $event['last_error']);
        self::assertNull($event['processed_at']);
    }

    public function testUncertainDeliveryKeepsTheSameEventId(): void
    {
        $publicId = $this->enqueue('mercure');
        $receivedIds = [];

        $sender = $this->createMock(SenderInterface::class);
        $sender->expects(self::never())->method('send');

        $hub = $this->createMock(HubInterface::class);

        $hub
            ->expects(self::exactly(2))
            ->method('publish')
            ->willReturnCallback(
                function (Update $update) use (&$receivedIds): string {
                    // Simular que el receptor recibió el evento.
                    $receivedIds[] = $update->getId();

                    if (count($receivedIds) === 1) {
                        // Pero el emisor no recibió la confirmación.
                        throw new \RuntimeException(
                            'Simulated response loss after delivery'
                        );
                    }

                    return 'accepted';
                }
            );

        $dispatcher = $this->dispatcher($sender, $hub);

        self::assertSame('retry', $dispatcher->dispatchOne());

        $this->makeAvailable($publicId);

        self::assertSame('delivered', $dispatcher->dispatchOne());

        self::assertSame(
            [
                'urn:uuid:'.$publicId,
                'urn:uuid:'.$publicId,
            ],
            $receivedIds
        );
    }

    private function dispatcher(
        SenderInterface $sender,
        HubInterface $hub
    ): OutboxDispatcher {
        $processSender = $this->createMock(SenderInterface::class);
        $processSender->expects(self::never())->method('send');

        return new OutboxDispatcher(
            $this->db,
            $sender,
            $hub,
            new NullLogger(),
            $processSender
        );
    }

    private function enqueue(string $destination): string
    {
        $writer = new OutboxWriter($this->db);

        $publicId = $this->db->transactional(
            function () use ($writer, $destination): string {
                if ($destination === 'messenger') {
                    return $writer->enqueue(
                        eventType: 'video_source.probe_requested',
                        destination: 'messenger',
                        aggregateId: '1',
                        payload: [
                            'sourcePublicId' => $this->sourceId(),
                        ]
                    );
                }

                return $writer->enqueue(
                    eventType: 'playback.progress_updated',
                    destination: 'mercure',
                    aggregateId: '456',
                    payload: [
                        'userId' => 123,
                        'progressId' => 456,
                        'state' => [
                            'videoPublicId' => $this->sourceId(),
                            'revision' => '1',
                            'positionSeconds' => 120,
                        ],
                    ],
                    topic: 'urn:user:123:playback'
                );
            }
        );

        $this->eventIds[] = $publicId;

        return $publicId;
    }

    private function makeAvailable(string $publicId): void
    {
        $this->db->executeStatement(
            'UPDATE outbox_event
             SET available_at = DATE_SUB(
                 CURRENT_TIMESTAMP,
                 INTERVAL 1 SECOND
             )
             WHERE public_id = ?',
            [$publicId]
        );
    }

    private function event(string $publicId): array
    {
        $event = $this->db->fetchAssociative(
            'SELECT * FROM outbox_event WHERE public_id = ?',
            [$publicId]
        );

        self::assertIsArray($event);

        return $event;
    }

    private function sourceId(): string
    {
        return '11111111-1111-4111-8111-111111111111';
    }
}