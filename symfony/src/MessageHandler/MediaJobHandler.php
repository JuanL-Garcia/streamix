<?php

declare(strict_types = 1);

namespace App\MessageHandler;

use App\Exception\MediaClaimLostException;
use App\Message\CleanupVideoSource;
use App\Message\ExtractVideoSource;
use App\Message\PrepareVideoSource;
use App\Message\PrepareVideoTrack;
use App\Service\MediaJobCoordinator;
use App\Service\MediaJobProcessor;
use App\Service\MediaJobPublication;
use App\Service\MediaPlaybackStorage;
use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;
use Symfony\Component\Messenger\Attribute\AsMessageHandler;

final class MediaJobHandler
{
    private readonly \App\Service\MediaStorageRetention $retention;

    public function __construct(
        private readonly Connection $db,
        private readonly MediaJobCoordinator $coordinator,
        private readonly MediaJobProcessor $processor,
        private readonly MediaJobPublication $publication,
        private readonly MediaPlaybackStorage $storage,
        private readonly LoggerInterface $logger,
        private readonly \App\Service\MediaProgressStore $progress,
        ?\App\Service\MediaStorageRetention $retention = null,
    ) {
        // Compatible with already compiled worker containers when they renew naturally.
        $this->retention = $retention ?? new \App\Service\MediaStorageRetention($db, $storage, $logger);
    }

    #[AsMessageHandler(fromTransport: 'media_process')]
    public function extract(ExtractVideoSource $message): void
    {
        $this->run($message->jobPublicId, ['extract_audio']);
    }

    #[AsMessageHandler(fromTransport: 'media_process')]
    public function video(PrepareVideoSource $message): void
    {
        $this->run($message->jobPublicId, ['prepare_video']);
    }

    #[AsMessageHandler(fromTransport: 'media_process')]
    public function track(PrepareVideoTrack $message): void
    {
        $this->run(
            $message->jobPublicId,
            ['prepare_audio', 'prepare_subtitle']
        );
    }

    #[AsMessageHandler(fromTransport: 'media_process')]
    public function cleanup(CleanupVideoSource $message): void
    {
        $this->run($message->jobPublicId, ['cleanup_source']);
    }

    private function run(string $jobPublicId, array $allowedStages): void
    {
        $hint = $this->db->fetchAssociative(
            'SELECT source_public_id, stage
             FROM media_job
             WHERE public_id = ?',
            [$jobPublicId]
        );

        if ($hint === false) {
            return;
        }

        if (!in_array($hint['stage'], $allowedStages, true)) {
            throw new \LogicException('media.stage_mismatch');
        }

        $this->storage->withSourceLock(
            $hint['source_public_id'],
            $hint['stage'] === 'cleanup_source',
            function () use ($jobPublicId, $hint): void {
                $claim = $this->coordinator->claim(
                    $jobPublicId,
                    $hint['stage']
                );

                if ($claim === null) {
                    return;
                }

                // Limitar las renovaciones durante copias y borrados.
                $lastHeartbeat = 0.0;
                $lastReport = 0.0;
                $snapshot = ['outTimeSeconds' => 0.0, 'phase' => 'processing', 'lastAdvanceAt' => null];

                $heartbeat = function (?array $report = null) use (
                    $claim,
                    &$lastHeartbeat, &$lastReport, &$snapshot
                ): void {
                    $now = microtime(true);
                    if ($report !== null) {
                        $changedPhase = isset($report['phase']) && $report['phase'] !== $snapshot['phase'];
                        if (isset($report['outTimeSeconds']) && $report['outTimeSeconds'] > $snapshot['outTimeSeconds'])
                            $snapshot['lastAdvanceAt'] = gmdate(DATE_ATOM);
                        $snapshot['outTimeSeconds'] = max($snapshot['outTimeSeconds'], $report['outTimeSeconds'] ?? 0);
                        $snapshot['phase'] = $report['phase'] ?? $snapshot['phase'];
                        if ($changedPhase || $now - $lastReport >= 5) {
                            $this->progress->save($claim->jobPublicId, $claim->token, [...$snapshot, 'reportedAt' => gmdate(DATE_ATOM)]);
                            $lastReport = $now;
                        }
                    }


                    if ($now - $lastHeartbeat >= 10.0) {
                        $this->coordinator->heartbeat($claim);
                        $lastHeartbeat = $now;
                    }
                };

                try {
                    $output = $this->processor->process(
                        $claim,
                        $heartbeat
                    );
                } catch (MediaClaimLostException) {
                    return;
                } catch (\Throwable $exception) {
                    $this->logger->error('Media processing failed.', [
                        'jobPublicId' => $jobPublicId,
                        'stage' => $claim->stage,
                        'exception' => $exception,
                    ]);

                    try {
                        $this->coordinator->fail(
                            $claim,
                            'media.processing_failed',
                            !$exception instanceof \DomainException
                        );
                    } catch (MediaClaimLostException) {
                        // Otro intento o una retirada invalidó este trabajo.
                    }

                    return;
                }

                /*
                 * Mantener complete() fuera del catch de procesamiento.
                 * Un error de commit puede tener resultado ambiguo.
                 */
                try {
                    $this->coordinator->complete(
                        $claim,
                        $output,
                        $this->publication->commit(...)
                    );
                } catch (MediaClaimLostException) {
                    // No borrar archivos: conservamos el intento aislado.
                }
            }
        );
        if ($hint['stage'] !== 'cleanup_source') {
            try {
                $this->retention->cleanSource($hint['source_public_id'], includeFailures: false);
            } catch (\Throwable $exception) {
                // A cleanup failure must never turn a committed conversion into an error.
                $this->logger->error('Media work cleanup deferred to maintenance.', [
                    'sourcePublicId' => $hint['source_public_id'], 'exception' => $exception,
                ]);
            }
        }
    }
}