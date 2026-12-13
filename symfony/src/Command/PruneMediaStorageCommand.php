<?php

declare(strict_types=1);

namespace App\Command;

use App\Service\MediaStorageRetention;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Command\SignalableCommandInterface;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(name: 'app:media:prune', description: 'Limpia trabajo exitoso y archivos/registros fallidos tras 24 horas.')]
final class PruneMediaStorageCommand extends Command implements SignalableCommandInterface
{
    private bool $stopRequested = false;

    public function __construct(private readonly MediaStorageRetention $retention, private readonly LoggerInterface $logger)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('dry-run', null, InputOption::VALUE_NONE, 'Inspecciona elegibles y bytes sin borrar archivos ni registros.')
            ->addOption('watch', null, InputOption::VALUE_NONE, 'Ejecuta al arrancar y después cada 24 horas.');
    }

    public function getSubscribedSignals(): array { return [SIGTERM, SIGINT]; }
    public function handleSignal(int $signal, int|false $previousExitCode = 0): int|false
    {
        $this->stopRequested = true;
        return false;
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $watch = (bool) $input->getOption('watch');
        $dryRun = (bool) $input->getOption('dry-run');
        do {
            $errors = 0;
            $bytes = 0;
            $failed = 0;
            $busy = 0;
            $after = '';
            try {
                do {
                    $sources = $this->retention->candidates($after);
                    foreach ($sources as $source) {
                        if ($this->stopRequested) break;
                        $after = $source;
                        try {
                            $result = $this->retention->cleanSource($source, dryRun: $dryRun);
                            $bytes += $result['workBytes'] + $result['outputBytes'];
                            $failed += $result['failedJobs'];
                            $busy += (int) $result['busy'];
                            foreach ($result['jobs'] as $job) {
                                $output->writeln(json_encode(['dryRun' => $dryRun, 'sourcePublicId' => $source, ...$job], JSON_THROW_ON_ERROR));
                            }
                        } catch (\Throwable $e) {
                            ++$errors;
                            $this->logger->error('Media retention failed; source will be retried.', ['sourcePublicId' => $source, 'exception' => $e]);
                            $output->writeln('<error>Limpieza pendiente para '.$source.': '.$e->getMessage().'</error>');
                        }
                    }
                } while (!$this->stopRequested && count($sources) === 100);
            } catch (\Throwable $e) {
                ++$errors;
                $this->logger->error('Media retention sweep failed.', ['exception' => $e]);
                $output->writeln('<error>No se pudo completar el barrido de almacenamiento.</error>');
            }
            $output->writeln(sprintf('%s bytes=%d failedJobs=%d busySources=%d errors=%d', $dryRun ? 'DRY-RUN' : 'CLEANUP', $bytes, $failed, $busy, $errors));
            if (!$watch) return $errors > 0 ? Command::FAILURE : Command::SUCCESS;
            // MySQL may close an idle connection long before the next daily sweep.
            $this->retention->releaseConnection();
            // Separate service: does not occupy a Messenger worker or restart media conversions.
            $next = microtime(true) + 86400;
            while (!$this->stopRequested && microtime(true) < $next) usleep((int) (min(30, max(0, $next - microtime(true))) * 1000000));
        } while (!$this->stopRequested);
        return Command::SUCCESS;
    }
}
