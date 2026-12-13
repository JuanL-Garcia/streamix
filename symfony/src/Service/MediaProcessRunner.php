<?php

declare(strict_types =1 );

namespace App\Service;

use Symfony\Component\Process\Process;

final class MediaProcessRunner
{
    public function run(
        array $command,
        string $workingDirectory,
        callable $heartbeat,
        float $timeoutSeconds,
        int $outputLimit = 2_097_152,
    ): string {
        if (
            !is_finite($timeoutSeconds)
            || $timeoutSeconds <= 0
            || $outputLimit < 1
        ) {
            throw new \InvalidArgumentException(
                'Invalid media process limits.'
            );
        }

        $heartbeat();

        $process = new Process(
            $command,
            $workingDirectory,
            null,
            null,
            $timeoutSeconds
        );

        $stdout = '';
        $stderr = '';
        $bytes = 0;
        $progress = in_array('-progress', $command, true) ? new FfmpegProgressParser() : null;

        try {
            $process->start(
                function (string $type, string $chunk) use (
                    &$stdout,
                    &$stderr,
                    &$bytes,
                    $outputLimit, $progress, $heartbeat,
                ): void {
                    if ($type === Process::OUT && $progress !== null) {
                        $progress->push($chunk, $heartbeat);
                        return; // No acumular horas de informes de avance.
                    }
                    $bytes += strlen($chunk);

                    if ($bytes > $outputLimit) {
                        throw new \RuntimeException('media.output_limit');
                    }

                    if ($type === Process::OUT) {
                        $stdout .= $chunk;
                    } else {
                        $stderr .= $chunk;
                    }
                }
            );

            $lastHeartbeat = hrtime(true);

            while ($process->isRunning()) {
                $process->checkTimeout();

                // Ya conservamos nuestra propia salida acotada.
                $process->clearOutput();
                $process->clearErrorOutput();

                $elapsed = (hrtime(true) - $lastHeartbeat)
                    / 1_000_000_000;

                if ($elapsed >= 15) {
                    $heartbeat();
                    $lastHeartbeat = hrtime(true);
                }

                usleep(200_000);
            }

            $process->checkTimeout();

            if (!$process->isSuccessful()) {
                /*
                 * No devolver stderr a la API: puede contener rutas internas.
                 * Podemos registrarlo de forma acotada en el logger del worker.
                 */
                throw new \RuntimeException('media.process_failed');
            }

            $heartbeat();

            return $stdout;
        } finally {
            if ($process->isRunning()) {
                $process->stop(3);
            }
        }
    }
}