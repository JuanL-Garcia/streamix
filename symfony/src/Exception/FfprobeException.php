<?php

/** Conserva la causa del fallo de análisis para clasificar errores y decidir sus reintentos. */

declare(strict_types=1);

namespace App\Exception;

final class FfprobeException extends \RuntimeException
{
    public function __construct(public readonly string $reason, ?\Throwable $previous = null)
    {
        parent::__construct($reason, 0, $previous);
    }
}
