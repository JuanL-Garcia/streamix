<?php

/** Entrega eventos confirmados del outbox y permite mantener el despachador en ejecución. */

declare(strict_types=1);

namespace App\Command;

use App\Service\OutboxDispatcher;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Command\SignalableCommandInterface;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:outbox:dispatch',
    description: 'Entrega eventos pendientes a Messenger o Mercure.',
)]
final class DispatchOutboxCommand extends Command implements SignalableCommandInterface
{
    private bool $stopRequested = false;

    public function __construct(private readonly OutboxDispatcher $dispatcher)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption(
            'watch',
            null,
            InputOption::VALUE_NONE,
            'Esperar nuevos eventos cuando no haya pendientes.',
        )
            ->addOption(
                'limit',
                null,
                InputOption::VALUE_REQUIRED,
                'Máximo de eventos por ejecución.',
                '100',
            )
            ->addOption(
                'time-limit',
                null,
                InputOption::VALUE_REQUIRED,
                'Tiempo máximo en segundos.',
                '3600',
            );
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);

        $limit = filter_var($input->getOption('limit'), FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1],
        ]);

        $timeLimit = filter_var($input->getOption('time-limit'), FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1],
        ]);

        if ($limit === false || $timeLimit === false) {
            $io->error('limit y time-limit deben ser enteros positivos.');

            return Command::INVALID;
        }

        $this->stopRequested = false;
        $watch = (bool) $input->getOption('watch');
        $startedAt = hrtime(true);

        $counts = [
            'delivered' => 0,
            'retry' => 0,
            'failed' => 0,
            'claim_lost' => 0,
        ];

        $processed = 0;

        while (
            !$this->stopRequested &&
            $processed < $limit &&
            (hrtime(true) - $startedAt) / 1_000_000_000 < $timeLimit
        ) {
            $result = $this->dispatcher->dispatchOne();

            if ($result === 'idle') {
                if (!$watch) {
                    break;
                }

                usleep(500_000);

                continue;
            }

            ++$processed;
            ++$counts[$result];
        }

        $io->table(
            ['Resultado', 'Cantidad'],
            array_map(
                static fn(string $status, int $count): array => [$status, $count],
                array_keys($counts),
                array_values($counts),
            ),
        );

        return $counts['retry'] > 0 || $counts['failed'] > 0 || $counts['claim_lost'] > 0
            ? Command::FAILURE
            : Command::SUCCESS;
    }

    public function getSubscribedSignals(): array
    {
        if (!extension_loaded('pcntl')) {
            return [];
        }

        return [SIGTERM, SIGINT];
    }

    public function handleSignal(int $signal, int|false $previousExitCode = 0): int|false
    {
        $this->stopRequested = true;

        return false;
    }
}
