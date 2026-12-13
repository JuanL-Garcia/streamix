<?php

declare(strict_types = 1);

namespace App\Service;

use App\Entity\OutboxEvent;
use Doctrine\DBAL\Connection;

final class OutboxWriter
{
    public function __construct(private readonly Connection $connection){
        // ...
    }

    public function enqueue(
        string $eventType,
        string $destination,
        string $aggregateId,
        array $payload,
        ?string $topic = null,
        ?string $deduplicationKey = null,
        int $delaySeconds = 0,
    ): string {

        if(!$this->connection->isTransactionActive()){
            throw new \LogicException('Outbos events must be created inside a transaction.');
        }

        if($delaySeconds < 0 || $delaySeconds > 86400){
            throw new \InvalidArgumentException('Invalid outbox delay');
        }

        // Reutilizamos el generador de UUID que ya tiene la entidad
        $publicId = (new OutboxEvent())->getPublicId();

        $this->connection->executeStatement(
            <<<'SQL'
            INSERT INTO outbox_event (
                public_id,
                event_type,
                destination,
                aggregate_id,
                topic,
                payload,
                deduplication_key,
                status,
                attempts,
                claim_token,
                locked_until,
                available_at,
                processed_at,
                last_error,
                created_at
            ) VALUES (
                :publicId,
                :eventType,
                :destination,
                :aggregateId,
                :topic,
                :payload,
                :deduplicationKey,
                'pending',
                0,
                NULL,
                NULL,
                TIMESTAMPADD(second, :delaySeconds, CURRENT_TIMESTAMP),
                NULL,
                NULL,
                CURRENT_TIMESTAMP
            )
            SQL,
            [
                'publicId'         => $publicId,
                'eventType'        => $eventType,
                'destination'      => $destination,
                'aggregateId'      => $aggregateId,
                'topic'            => $topic,
                'payload'          => json_encode(
                    $payload,
                    JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE
                ),
                'deduplicationKey' => $deduplicationKey,
                'delaySeconds'     => $delaySeconds,
            ]
        );

        return $publicId;
    }
}