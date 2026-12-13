<?php

declare(strict_types = 1);

namespace App\Service;

use App\Entity\OutboxEvent;
use App\Message\CleanupVideoSource;
use App\Message\ProbeVideoSource;
use App\Message\ExtractVideoSource;
use App\Message\PrepareVideoSource;
use App\Message\PrepareVideoTrack;
use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Messenger\Envelope;
use Symfony\Component\Messenger\Transport\Sender\SenderInterface;

final class OutboxDispatcher
{
    public function __construct(
        private readonly Connection $connection,

        #[Autowire(service: 'messenger.transport.media_probe')]
        private readonly SenderInterface $probeSender,

        #[Autowire(service: 'app.outbox.mercure_hub')]
        private readonly HubInterface $hub,

        private readonly LoggerInterface $logger,

        #[Autowire(service: 'messenger.transport.media_process')]
        private readonly SenderInterface $processSender,
    ){

    }

    /**
     * Devuelve:
     * idle, delivered, retry, failed o claim_lost
     */
    public function dispatchOne(): string {
        if($this->connection->isTransactionActive()){
            throw new \LogicException('Outbox dispatch must start outside a transaction.');
        }

        $event = $this->claim();

        if($event === null){
            return 'idle';
        }

        // Separar validación de entrega
        // un payload iválido no se arregla reintentándolo
        try{
            $message = $this->buildMessage($event);
        } catch(\InvalidArgumentException | \JsonException $exception){
            return $this->recordFailure($event, $exception, true);
        }

        try{
            if($message instanceof ProbeVideoSource){
                $this->probeSender->send(new Envelope($message));
            } /*else{
                $this->hub->publish($message);
            }*/
            elseif($message instanceof ExtractVideoSource || 
                   $message instanceof PrepareVideoSource || 
                   $message instanceof PrepareVideoTrack  ||
                   $message instanceof CleanupVideoSource
            ){
                $this->processSender->send(new Envelope($message));
            }else{
                $this->hub->publish($message);
            }
        } catch(\Throwable $exception){
            return $this->recordFailure($event, $exception, false);
        }

        /**
         * Esta confirmación queda fuera del catch de envío.
         * 
         * Si MySQL falla aquí, el mensaje pudo haberse entregado.
         * Dejamos que el reclamo venza para volver a intentarlo
         */
        $affected = $this->connection->executeStatement(
            <<<'SQL'
            UPDATE outbox_event
            SET
                status = 'delivered',
                processed_at = CURRENT_TIMESTAMP,
                claim_token = NULL,
                locked_until = NULL,
                last_error = NULL
            WHERE
                id = :id
                AND status = 'processing'
                AND claim_token = :token
                AND locked_until > CURRENT_TIMESTAMP
            SQL,
            [
                'id'    => $event['id'],
                'token' => $event['claim_token'],
            ]
        );

        return $affected === 1 ? 'delivered' : 'claim_lost';
    }

    private function claim(): ?array {
        return $this->connection->transactional(
            function(Connection $db): ?array {
                $event = $db->fetchAssociative(
                    <<<'SQL'
                    SELECT *
                    FROM outbox_event
                    WHERE
                        (
                            status = 'pending'
                            AND available_at <= CURRENT_TIMESTAMP
                        )
                        OR
                        (
                            status = 'processing'
                            AND locked_until <= CURRENT_TIMESTAMP
                        )
                    ORDER BY available_at, id
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED
                    SQL
                );

                if($event === false){
                    return null;
                }

                $token =(new OutboxEvent())->getPublicId();

                $db->executeStatement(
                    <<<'SQL'
                    UPDATE outbox_event
                    SET
                        status = 'processing',
                        claim_token = :token,
                        locked_until = DATE_ADD(
                            CURRENT_TIMESTAMP,
                            INTERVAL 120 SECOND
                        ),
                        attempts = attempts + 1
                    WHERE id = :id
                    SQL,
                    [
                        'id'    => $event['id'],
                        'token' => $token,
                    ]
                );

                $event['claim_token'] = $token;
                $event['attempts'] = (int)$event['attempts'] + 1;

                return $event;
            }
        );
    }

    private function buildMessage(array $event,): ProbeVideoSource
                                                | ExtractVideoSource
                                                | PrepareVideoSource
                                                | PrepareVideoTrack
                                                | CleanupVideoSource
                                                | Update {
        $payload = json_decode((string)$event['payload'], true, 64, JSON_THROW_ON_ERROR);

        if(!is_array($payload)){
            throw new \InvalidArgumentException('outbox.invalid_payload');
        }

        $mediaTypes = [
            'media.extract_requested', 
            'media.video_prepare_requested', 
            'media.track_prepare_requested',
            'media.cleanup_requested',
        ];

        if($event['destination'] == 'messenger' && 
           in_array($event['event_type'], $mediaTypes, true)
        ){
            $jobPublicId = $payload['jobPublicId'] ?? null;

            if(!is_string($jobPublicId) || 
               preg_match(
                '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-'
               .'[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/',
                $jobPublicId) !== 1
            ){
                throw new \InvalidArgumentException('outbox.invalid_job_public_id');
            }

            return match($event['event_type']){
                'media.extract_requested'       => new ExtractVideoSource($jobPublicId),
                'media.video_prepare_requested' => new PrepareVideoSource($jobPublicId),
                'media.track_prepare_requested' => new PrepareVideoTrack($jobPublicId),
                'media.cleanup_requested'       => new CleanupVideoSource($jobPublicId),
            };
        }

        if (
            $event['destination'] === 'mercure'
            && $event['event_type'] === 'playback.progress_updated'
        ) {
            $userId = $payload['userId'] ?? null;
            $progressId = $payload['progressId'] ?? null;
            $state = $payload['state'] ?? null;

            if (
                !is_int($userId)
                || $userId < 1
                || !is_int($progressId)
                || $progressId < 1
                || !is_array($state)
                || !is_string($state['videoPublicId'] ?? null)
                || preg_match(
                    '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-'
                    .'[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/',
                    $state['videoPublicId']
                ) !== 1
                || !is_string($state['revision'] ?? null)
                || preg_match('/\A[1-9][0-9]*\z/', $state['revision']) !== 1
            ) {
                throw new \InvalidArgumentException(
                    'outbox.invalid_playback_payload'
                );
            }

            $expectedTopic = 'urn:user:'.$userId.':playback';

            if (
                $event['topic'] !== $expectedTopic
                || (string) $event['aggregate_id'] !== (string) $progressId
            ) {
                throw new \InvalidArgumentException('outbox.invalid_topic');
            }

            return new Update(
                topics: $expectedTopic,
                data: json_encode(
                    [
                        'eventId' => $event['public_id'],
                        'eventType' => $event['event_type'],
                        'data' => $payload,
                    ],
                    JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE
                ),
                private: true,
                id: 'urn:uuid:'.$event['public_id'],
            );
        }

        $sourcePublicId = $payload['sourcePublicId'] ?? null;

        if(
            !is_string($sourcePublicId) ||
            preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-'.
                       '[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',
                       $sourcePublicId
            ) !== 1
        ){
            throw new \InvalidArgumentException('outbox.invalid_source_public_id');
        }

        if($event['destination'] === 'messenger' && 
           $event['event_type'] === 'video_source.probe_requested'){

            return new ProbeVideoSource($sourcePublicId);

        }

        if($event['destination'] === 'mercure' && 
           in_array(
                $event['event_type'], 
                [
                    'video_source.analysis_completed',
                    'video_source.playback_ready',
                    'video_source.deleted',
                    'video_track.playback_ready',
                ]
            )
        ){

            $expectedTopic = 'urn:video-source:'.$sourcePublicId;

            if($event['topic'] !== $expectedTopic){
                throw new \InvalidArgumentException('outbox.invalid_topic');
            }

            return new Update(
                topics: $expectedTopic,
                data: json_encode(
                    [
                        'eventId'   => $event['public_id'],
                        'eventType' => $event['event_type'],
                        'data'      => $payload,
                    ],
                    JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE
                ),
                private: true,
                id: 'urn:uuid:'.$event['public_id'],
            );
        }

        throw new \InvalidArgumentException('outbox.unsupported_event');
    }

    private function recordFailure(
        array $event, 
        \Throwable $exception, 
        bool $permanent,
    ): string {

        $attempts = (int)$event['attempts'];
        $delay = min(300, 5 * (2 ** min(6, max(0, $attempts - 1))) + random_int(0, 5));

        $status = $permanent ? 'failed' : 'pending';

        // Guardar un diagnóstico acotado, sin payload ni credenciales.
        $error = $permanent ? 'outbox.invalid_event' : 'outbox.delivery_failed';

        $affected = $this->connection->executeStatement(
            <<<'SQL'
            UPDATE outbox_event
            SET
                status = :status,
                available_at = TIMESTAMPADD(
                    SECOND,
                    :delay,
                    CURRENT_TIMESTAMP
                ),
                claim_token = NULL,
                locked_until = NULL,
                last_error = :error
            WHERE
                id = :id
                AND status = 'processing'
                AND claim_token = :token
                AND locked_until > CURRENT_TIMESTAMP
            SQL,
            [
                'status' => $status,
                'delay'  => (int)$delay,
                'error'  => $error,
                'id'     => $event['id'],
                'token'  => $event['claim_token'],
            ]
        );

        $this->logger->warning('Outbox delivery failed.', [
            'eventId'        => $event['public_id'],
            'eventType'      => $event['event_type'],
            'attempts'       => $attempts,
            'permanent'      => $permanent,
            'exceptionClass' => $exception::class,
            'claimRetained'  => $affected === 1,
        ]);

        if($affected !== 1){
            return 'claim_lost';
        }

        return $permanent ? 'failed' : 'retry';
    }
}