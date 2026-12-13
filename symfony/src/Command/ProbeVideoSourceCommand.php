<?php

declare(strict_types=1);

namespace App\Command;

#use App\Message\ProbeVideoSource;
use App\Service\OutboxWriter;
use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;
#use Symfony\Component\Messenger\MessageBusInterface;

#[AsCommand(
    name: 'app:video-source:probe',
    description: 'Envía una fuente original a la cola de análisis.'
)]
final class ProbeVideoSourceCommand extends Command
{
    public function __construct(
        private readonly Connection $connection,
        #private readonly MessageBusInterface $bus,
        private readonly OutboxWriter $outbox,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addArgument(
                'publicId',
                InputArgument::REQUIRED,
                'UUID de VideoSource, no del video.'
            )
            ->addOption(
                'force',
                null,
                InputOption::VALUE_NONE,
                'Solicita nuevamente el análisis de una fuente terminada.'
            );
    }

    protected function execute(
        InputInterface $input,
        OutputInterface $output,
    ): int {
        $io = new SymfonyStyle($input, $output);

        $publicId = strtolower(
            trim((string) $input->getArgument('publicId'))
        );

        $force = (bool) $input->getOption('force');

        try {
            $shouldDispatch = $this->prepare($publicId, $force);
        } catch (\DomainException $exception) {
            $io->error($exception->getMessage());

            return Command::FAILURE;
        }

        if (!$shouldDispatch) {
            $io->note(
                'La fuente ya tiene el análisis y sus pistas procesados. '
                .'Utiliza --force para solicitar otro análisis.'
            );

            return Command::SUCCESS;
        }

        /*
         * El mensaje se envía después de confirmar la preparación en MySQL.
         * El outbox resolverá posteriormente la entrega durable entre ambos.
         */
        /*
        try {
            $this->bus->dispatch(new ProbeVideoSource($publicId));
        } catch (\Throwable $exception) {
            $io->error(
                'No se pudo confirmar el envío a la cola. '
                .'Puedes repetir el comando sin --force.'
            );

            throw $exception;
        }
        */

        $io->success(
            'Solicitud enviada a la cola. '
            .'El análisis se ejecutará en segundo plano.'
        );

        return Command::SUCCESS;
    }

    private function prepare(string $publicId, bool $force): bool
    {
        return $this->connection->transactional(
            function (Connection $db) use ($publicId, $force): bool {
                $videoId = $db->fetchOne(
                    <<<'SQL'
                    SELECT video_id
                    FROM video_source
                    WHERE public_id = :publicId
                    SQL,
                    ['publicId' => $publicId]
                );

                if ($videoId === false) {
                    throw new \DomainException(
                        'No existe una fuente con ese UUID.'
                    );
                }

                // Mismo orden de bloqueo que la subida y la sincronización.
                $video = $db->fetchAssociative(
                    <<<'SQL'
                    SELECT id, current_source_id
                    FROM video
                    WHERE id = :id
                    FOR UPDATE
                    SQL,
                    ['id' => $videoId]
                );

                if ($video === false) {
                    throw new \DomainException(
                        'El video ya no existe.'
                    );
                }

                $source = $db->fetchAssociative(
                    <<<'SQL'
                    SELECT
                        id,
                        video_id,
                        status,
                        probe_metadata,
                        CASE
                            WHEN locked_until > CURRENT_TIMESTAMP THEN 1
                            ELSE 0
                        END AS lease_active
                    FROM video_source
                    WHERE public_id = :publicId
                    FOR UPDATE
                    SQL,
                    ['publicId' => $publicId]
                );

                if (
                    $source === false
                    || (int) $source['video_id'] !== (int) $videoId
                ) {
                    throw new \DomainException(
                        'La fuente ya no pertenece al video esperado.'
                    );
                }

                if ((int) $source['lease_active'] === 1) {
                    throw new \DomainException(
                        'La fuente tiene un reclamo vigente. '
                        .'Espera a que termine o venza antes de reenviarla.'
                    );
                }

                if (
                    !in_array(
                        $source['status'],
                        ['uploaded', 'probing', 'probe_failed', 'probed'],
                        true
                    )
                ) {
                    throw new \DomainException(
                        'El estado actual no permite solicitar el análisis.'
                    );
                }

                if ($force) {
                    /*
                     * Este comando todavía no administra reprocesamientos
                     * de una fuente activa para reproducción.
                     */
                    if (
                        $video['current_source_id'] !== null
                        && (int) $video['current_source_id']
                            === (int) $source['id']
                    ) {
                        throw new \DomainException(
                            'No se puede forzar el análisis de la fuente '
                            .'activa para reproducción con este comando.'
                        );
                    }

                    $latestSourceId = $db->fetchOne(
                        <<<'SQL'
                        SELECT id
                        FROM video_source
                        WHERE video_id = :videoId
                        ORDER BY version DESC
                        LIMIT 1
                        FOR UPDATE
                        SQL,
                        ['videoId' => $videoId]
                    );

                    if ((int) $latestSourceId !== (int) $source['id']) {
                        throw new \DomainException(
                            'Solo se permite forzar el análisis '
                            .'del original más reciente.'
                        );
                    }
                }

                if ($source['status'] === 'probed') {
                    $metadata = json_decode(
                        $source['probe_metadata'] ?? '{}',
                        true,
                        64,
                        JSON_THROW_ON_ERROR
                    );

                    $complete = is_array($metadata)
                        && ($metadata['analysisVersion'] ?? 0) >= 1;

                    if ($complete && !$force) {
                        return false;
                    }

                    if ($force) {
                        /*
                         * Volvemos a dejar la fuente pendiente.
                         * Conservamos pistas, correcciones, duración,
                         * metadatos anteriores y contador de intentos.
                         */
                        $db->executeStatement(
                            <<<'SQL'
                            UPDATE video_source
                            SET
                                status = 'uploaded',
                                claim_token = NULL,
                                locked_until = NULL,
                                error_code = NULL,
                                updated_at = CURRENT_TIMESTAMP
                            WHERE id = :id
                            SQL,
                            ['id' => $source['id']]
                        );
                    }
                }
                
                $this->outbox->enqueue(
                    eventType: 'video_source.probe_requested',
                    destination: 'messenger',
                    aggregateId: $publicId,
                    payload: ['sourcePublicId' => $publicId,],
                );
                
                return true;
            }
        );
    }
}