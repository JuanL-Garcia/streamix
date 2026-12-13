<?php

/** Interpreta el avance de FFmpeg y lo convierte a valores utilizables por los procesos. */

declare(strict_types=1);
namespace App\Service;
final class FfmpegProgressParser
{
    private string $buffer = '';
    private array $record = [];
    public function push(string $chunk, callable $report): void
    {
        // Los bloques recibidos pueden cortar una línea; solo se procesan registros completos.
        $this->buffer .= $chunk;
        while (($end = strpos($this->buffer, "\n")) !== false) {
            $line = trim(substr($this->buffer, 0, $end));
            $this->buffer = substr($this->buffer, $end + 1);
            [$key, $value] = array_pad(explode('=', $line, 2), 2, '');
            if ($key === 'out_time_us' && is_numeric($value)) {
                $this->record['outTimeSeconds'] = max(0.0, (float) $value / 1000000);
            }
            if ($key === 'progress') {
                $report([
                    ...$this->record,
                    'phase' => $value === 'end' ? 'verifying' : 'processing',
                ]);
                $this->record = [];
            }
        }
        // Limita el búfer si la salida deja de entregar separadores de línea.
        if (strlen($this->buffer) > 8192) {
            $this->buffer = '';
        }
    }
}
