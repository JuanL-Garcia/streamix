<?php

declare(strict_types = 1);

namespace App\Service;

use App\Entity\MediaJob;
use Doctrine\DBAL\Connection;

final class MediaJobWriter
{
    public const EVENTS = [
        'extract_audio'    => 'media.extract_requested',
        'prepare_video'    => 'media.video_prepare_requested',
        'prepare_audio'    => 'media.track_prepare_requested',
        'prepare_subtitle' => 'media.track_prepare_requested',
        'cleanup_source'   => 'media.cleanup_requested',
    ];

    public function __construct(
        private readonly Connection $connection,
        private readonly OutboxWriter $outbox,
    ) {
    }

    /**
     * El llamador debe haber bloqueado previamente el video y la fuente.
     */
    public function create(
        string $sourcePublicId,
        string $videoPublicId,
        string $generation,
        string $stage,
        ?int $trackId,
        array $input,
    ): string {

        if (!$this->connection->isTransactionActive()) {
            throw new \LogicException('Media job creation requires a transaction.');
        }

        if (!isset(self::EVENTS[$stage])) {
            throw new \InvalidArgumentException('Unsupported media stage.');
        }

        $target = $trackId === null ? 'source' : (string) $trackId;
        $key = $generation.':'.$stage.':'.$target;

        $existing = $this->connection->fetchAssociative(
            'SELECT public_id, source_public_id, video_public_id
             FROM media_job
             WHERE deduplication_key = ?
             FOR UPDATE',
            [$key]
        );

        if ($existing !== false) {
            if ($existing['source_public_id'] !== $sourcePublicId
                || $existing['video_public_id'] !== $videoPublicId
            ) {
                throw new \LogicException('Media job identity mismatch.');
            }

            return $existing['public_id'];
        }

        $publicId = (new MediaJob())->getPublicId();
        $input['generation'] = $generation;

        $this->connection->executeStatement(
            <<<'SQL'
            INSERT INTO media_job (
                public_id,
                source_public_id,
                video_public_id,
                track_id,
                stage,
                status,
                input_metadata,
                deduplication_key,
                attempts,
                created_at,
                updated_at
            ) VALUES (
                :publicId,
                :source,
                :video,
                :track,
                :stage,
                'pending',
                :input,
                :deduplication,
                0,
                CURRENT_TIMESTAMP,
                CURRENT_TIMESTAMP
            )
            SQL,
            [
                'publicId'      => $publicId,
                'source'        => $sourcePublicId,
                'video'         => $videoPublicId,
                'track'         => $trackId,
                'stage'         => $stage,
                'input'         => json_encode($input, JSON_THROW_ON_ERROR),
                'deduplication' => $key,
            ]
        );

        $this->dispatch($publicId, $sourcePublicId, $stage, 0);

        return $publicId;
    }

    public function dispatch(
        string $jobPublicId,
        string $sourcePublicId,
        string $stage,
        int $attempt,
        int $delaySeconds = 0,
    ): void {
        $eventType = self::EVENTS[$stage] ?? null;

        if ($eventType === null) {
            throw new \InvalidArgumentException('Unsupported media stage.');
        }

        $this->outbox->enqueue(
            eventType: $eventType,
            destination: 'messenger',
            aggregateId: $sourcePublicId,
            payload: ['jobPublicId' => $jobPublicId],
            deduplicationKey: 'media-dispatch:'.$jobPublicId.':'.$attempt,
            delaySeconds: $delaySeconds,
        );
    }
}