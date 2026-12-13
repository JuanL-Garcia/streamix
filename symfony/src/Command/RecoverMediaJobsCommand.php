<?php

/** Recupera trabajos multimedia según sus condiciones de bloqueo y disponibilidad. */

declare(strict_types=1);

namespace App\Command;

use App\Service\MediaJobCoordinator;
use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:media-jobs:recover',
    description: 'Recupera trabajos de procesamiento con reclamos vencidos.',
)]
final class RecoverMediaJobsCommand extends Command
{
    public function __construct(
        private readonly Connection $connection,
        private readonly MediaJobCoordinator $coordinator,
    ) {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $jobs = $this->connection->fetchFirstColumn(
            <<<'SQL'
            SELECT public_id
            FROM media_job
            WHERE status = 'running'
              AND locked_until <= CURRENT_TIMESTAMP
              AND stage IN (
                  'extract_audio',
                  'prepare_video',
                  'prepare_audio',
                  'prepare_subtitle',
                  'cleanup_source'
              )
            ORDER BY locked_until, id
            LIMIT 100
            SQL
            ,
        );

        $recovered = 0;

        foreach ($jobs as $jobPublicId) {
            if ($this->coordinator->recoverExpired($jobPublicId)) {
                ++$recovered;
            }
        }

        (new SymfonyStyle($input, $output))->success(
            sprintf('Trabajos recuperados o finalizados: %d.', $recovered),
        );

        return Command::SUCCESS;
    }
}
