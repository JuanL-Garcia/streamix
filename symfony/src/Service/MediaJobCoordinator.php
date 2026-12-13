<?php

declare(strict_types = 1);

namespace App\Service;

use App\DTO\Media\MediaJobClaim;
use App\Entity\MediaJob;
use App\Exception\MediaClaimLostException;
use Doctrine\DBAL\Connection;

final class MediaJobCoordinator
{
    private const MAX_ATTEMPTS = 3;

    public function __construct(
        private readonly Connection $connection,
        private readonly MediaJobWriter $writer,
    ) {
    }

    public function claim(
        string $jobPublicId,
        string $expectedStage,
    ): ?MediaJobClaim {
        $this->requireOutsideTransaction();

        return $this->connection->transactional(
            function () use ($jobPublicId, $expectedStage): ?MediaJobClaim {
                $context = $this->lockContext($jobPublicId);

                if ($context === null) {
                    return null;
                }

                [$job, $source, $video, $input] = $context;

                if ($job['stage'] !== $expectedStage) {
                    throw new \DomainException('media.stage_mismatch');
                }

                if (in_array(
                    $job['status'],
                    ['succeeded', 'failed', 'cancelled'],
                    true
                )) {
                    return null;
                }

                if (!$this->isCurrent($context)) {
                    $this->cancel((int) $job['id']);
                    return null;
                }

                if (
                    $job['status'] === 'running' && 
                    (int) $job['lease_active'] === 1
                ) {
                    // Otro trabajador es propietario del mismo trabajo.
                    return null;
                }

                if ((int) $job['available'] !== 1) {
                    return null;
                }

                if ((int) $job['attempts'] >= self::MAX_ATTEMPTS) {
                    $this->markFailed(
                        (int) $job['id'],
                        'media.attempts_exhausted'
                    );
                    return null;
                }

                $token = (new MediaJob())->getPublicId();

                $this->connection->executeStatement(
                    <<<'SQL'
                    UPDATE media_job
                    SET status = 'running',
                        attempts = attempts + 1,
                        claim_token = :token,
                        locked_until = DATE_ADD(
                            CURRENT_TIMESTAMP,
                            INTERVAL 120 SECOND
                        ),
                        heartbeat_at = CURRENT_TIMESTAMP,
                        available_at = NULL,
                        error_code = NULL,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = :id
                    SQL,
                    ['id' => $job['id'], 'token' => $token]
                );

                return new MediaJobClaim(
                    jobPublicId: $job['public_id'],
                    sourcePublicId: $job['source_public_id'],
                    videoPublicId: $job['video_public_id'],
                    generation: $input['generation'],
                    stage: $job['stage'],
                    token: $token,
                    trackId: $job['track_id'] === null
                        ? null
                        : (int) $job['track_id'],
                    input: $input,
                );
            }
        );
    }

    public function heartbeat(MediaJobClaim $claim): void
    {
        $this->requireOutsideTransaction();

        $this->connection->transactional(
            function () use ($claim): void {
                $context = $this->lockContext($claim->jobPublicId);
                $this->requireOwned($context, $claim);

                $this->connection->executeStatement(
                    <<<'SQL'
                    UPDATE media_job
                    SET locked_until = DATE_ADD(
                            CURRENT_TIMESTAMP,
                            INTERVAL 120 SECOND
                        ),
                        heartbeat_at = CURRENT_TIMESTAMP,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE public_id = ?
                    SQL,
                    [$claim->jobPublicId]
                );
            }
        );
    }

    /**
     * $commit escribe únicamente cambios de BD.
     * No debe ejecutar FFmpeg, mover archivos ni enviar mensajes directamente.
     *
     * La futura publicación o creación del siguiente trabajo ocurre aquí,
     * dentro de la misma transacción que confirma este trabajo.
     */
    public function complete(
        MediaJobClaim $claim,
        array $verifiedOutput,
        callable $commit,
    ): void {
        $this->requireOutsideTransaction();

        $this->connection->transactional(
            function () use ($claim, $verifiedOutput, $commit): void {
                $context = $this->lockContext($claim->jobPublicId);
                $this->requireOwned($context, $claim);

                $commit($this->connection, $claim, $verifiedOutput);

                $affected = $this->connection->executeStatement(
                    <<<'SQL'
                    UPDATE media_job
                    SET status = 'succeeded',
                        output_metadata = :output,
                        claim_token = NULL,
                        locked_until = NULL,
                        available_at = NULL,
                        error_code = NULL,
                        finished_at = CURRENT_TIMESTAMP,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE public_id = :job
                      AND status = 'running'
                      AND claim_token = :token
                      AND locked_until > CURRENT_TIMESTAMP
                    SQL,
                    [
                        'output' => json_encode(
                            $verifiedOutput,
                            JSON_THROW_ON_ERROR
                        ),
                        'job'    => $claim->jobPublicId,
                        'token'  => $claim->token,
                    ]
                );

                if ($affected !== 1) {
                    // Revierte también los cambios realizados por $commit.
                    throw new MediaClaimLostException();
                }
            }
        );
    }

    public function fail(
        MediaJobClaim $claim,
        string $errorCode,
        bool $retryable,
    ): void {
        $this->requireOutsideTransaction();

        if (
            strlen($errorCode) > 120
            || preg_match('/^[a-z0-9_.]+$/D', $errorCode) !== 1
        ) {
            throw new \InvalidArgumentException('Invalid media error code.');
        }

        $this->connection->transactional(
            function () use ($claim, $errorCode, $retryable): void {
                $context = $this->lockContext($claim->jobPublicId);
                $this->requireOwned($context, $claim);
                $job = $context[0];

                if (
                    !$retryable || 
                    (int) $job['attempts'] >= self::MAX_ATTEMPTS
                ) {
                    $this->markFailed((int) $job['id'], $errorCode);
                    return;
                }

                $this->retry($job, $errorCode);
            }
        );
    }

    /**
     * Recupera únicamente un trabajo cuyo reclamo venció.
     * Puede invocarlo un comando periódico.
     */
    public function recoverExpired(string $jobPublicId): bool
    {
        $this->requireOutsideTransaction();

        return $this->connection->transactional(
            function () use ($jobPublicId): bool {
                $context = $this->lockContext($jobPublicId);

                if ($context === null) {
                    return false;
                }

                $job = $context[0];

                if (
                    $job['status'] !== 'running' || 
                    (int) $job['lease_active'] === 1
                ) {
                    return false;
                }

                if (!$this->isCurrent($context)) {
                    $this->cancel((int) $job['id']);
                    return true;
                }

                if ((int) $job['attempts'] >= self::MAX_ATTEMPTS) {
                    $this->markFailed((int) $job['id'], 'media.attempts_exhausted');
                } else {
                    $this->retry($job, 'media.worker_lost');
                }

                return true;
            }
        );
    }

    private function retry(array $job, string $errorCode): void
    {
        $attempt = (int) $job['attempts'];
        $delay = min(300, 60 * (2 ** max(0, $attempt - 1)));

        $this->connection->executeStatement(
            <<<'SQL'
            UPDATE media_job
            SET status = 'retry',
                available_at = TIMESTAMPADD(
                    SECOND,
                    :delay,
                    CURRENT_TIMESTAMP
                ),
                claim_token = NULL,
                locked_until = NULL,
                error_code = :error,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
            SQL,
            [
                'id'    => $job['id'],
                'delay' => $delay,
                'error' => $errorCode,
            ]
        );

        $this->writer->dispatch(
            $job['public_id'],
            $job['source_public_id'],
            $job['stage'],
            $attempt,
            $delay
        );
    }

    private function lockContext(string $jobPublicId): ?array
    {
        // Primera lectura solo para descubrir el orden de bloqueo.
        $hint = $this->connection->fetchAssociative(
            'SELECT video_public_id, source_public_id
             FROM media_job WHERE public_id = ?',
            [$jobPublicId]
        );

        if ($hint === false) {
            return null;
        }

        $video = $this->connection->fetchAssociative(
            'SELECT id, public_id, current_source_id
             FROM video WHERE public_id = ? FOR UPDATE',
            [$hint['video_public_id']]
        );

        $source = $this->connection->fetchAssociative(
            'SELECT
                id, 
                public_id, 
                version, 
                storage_key,
                original_filename, 
                size_bytes, 
                sha256, 
                status, 
                probe_metadata, 
                duration_seconds, 
                playback_storage_key, 
                error_code, 
                attempts, 
                claim_token, 
                locked_until, 
                created_at, 
                updated_at, 
                video_id,
                processing_generation
             FROM video_source 
             WHERE public_id = ? 
             FOR UPDATE',
            [$hint['source_public_id']]
        );

        $job = $this->connection->fetchAssociative(
            <<<'SQL'
            SELECT
                id, 
                public_id, 
                source_public_id, 
                video_public_id, 
                track_id, 
                stage, 
                status, 
                input_metadata, 
                output_metadata, 
                deduplication_key, 
                attempts, 
                claim_token, 
                locked_until, 
                heartbeat_at, 
                error_code, 
                created_at, 
                updated_at, 
                finished_at,
                CASE WHEN locked_until > CURRENT_TIMESTAMP
                    THEN 1 ELSE 0 END AS lease_active,
                CASE WHEN available_at IS NULL
                          OR available_at <= CURRENT_TIMESTAMP
                    THEN 1 ELSE 0 END AS available
            FROM media_job
            WHERE public_id = ?
            FOR UPDATE
            SQL,
            [$jobPublicId]
        );

        if ($job === false) {
            return null;
        }

        if (
            $job['source_public_id'] !== $hint['source_public_id']
            || $job['video_public_id'] !== $hint['video_public_id']
        ) {
            throw new \LogicException('Media job identity changed.');
        }

        $input = json_decode(
            $job['input_metadata'],
            true,
            64,
            JSON_THROW_ON_ERROR
        );

        if (!is_array($input)) {
            throw new \LogicException('Invalid media job input.');
        }

        $track = null;

        if ($job['track_id'] !== null) {
            $track = $this->connection->fetchAssociative(
                'SELECT id, video_id, source_id, processing_status
                 FROM video_track WHERE id = ? FOR UPDATE',
                [$job['track_id']]
            );
        }

        return [$job, $source, $video, $input, $track];
    }

    private function isCurrent(array $context): bool
    {
        [$job, $source, $video, $input, $track] = $context;

        if($job['stage'] === 'cleanup_source'){
            /**
             * El servicio de retirada crea este trabajo en la misma transacción
             * que elimina la fuente.
             * 
             * El trabajo solamente puede comenzar cuando la fuente ya no existe.
             */
            return $source === false         &&
                   $job['track_id'] === null &&
                   ($input['cleanupAuthorized'] ?? false) === true &&
                   is_string($input['generation'] ?? null) &&
                   is_array($input['originalStorageKeys'] ?? null);
        }

        if (
            $source === false || 
            $video === false || 
            (int) $source['video_id'] !== (int) $video['id'] ||
            !in_array($source['status'], ['probed', 'ready'], true) || 
            !is_string($input['generation'] ?? null)||
            $input['generation'] !== $source['processing_generation']
        ) {
            return false;
        }

        if (
            $job['track_id'] !== null
            && (
                $track === false || 
                (int) $track['source_id'] !== (int) $source['id'] ||
                (int) $track['video_id'] !== (int) $video['id'] ||
                in_array(
                    $track['processing_status'],
                    ['missing', 'retired'],
                    true
                )
            )
        ) {
            return false;
        }

        return true;
    }

    private function requireOwned(
        ?array $context,
        MediaJobClaim $claim,
    ): void {
        if ($context === null) {
            throw new MediaClaimLostException();
        }

        $job = $context[0];

        if (
            !$this->isCurrent($context) || 
            $job['status'] !== 'running' ||
            $job['claim_token'] !== $claim->token ||
            $job['stage'] !== $claim->stage ||
            $context[3]['generation'] !== $claim->generation ||
            (int) $job['lease_active'] !== 1
        ) {
            throw new MediaClaimLostException();
        }
    }

    private function cancel(int $id): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
            UPDATE media_job
            SET status = 'cancelled',
                claim_token = NULL,
                locked_until = NULL,
                finished_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            SQL,
            [$id]
        );
    }

    private function markFailed(int $id, string $errorCode): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
            UPDATE media_job
            SET status = 'failed',
                error_code = ?,
                claim_token = NULL,
                locked_until = NULL,
                finished_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            SQL,
            [$errorCode, $id]
        );
    }

    private function requireOutsideTransaction(): void
    {
        if ($this->connection->isTransactionActive()) {
            throw new \LogicException(
                'Media job coordination must start outside a transaction.'
            );
        }
    }
}