<?php

/** Identifica la pista que debe preparar el consumidor de procesamiento. */

declare(strict_types=1);

namespace App\Message;

final readonly class PrepareVideoTrack
{
    public function __construct(public string $jobPublicId) {}
}
