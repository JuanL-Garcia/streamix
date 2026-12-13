<?php

/** Identifica la fuente que debe preparar el consumidor de procesamiento. */

declare(strict_types=1);

namespace App\Message;

final readonly class PrepareVideoSource
{
    public function __construct(public string $jobPublicId) {}
}
