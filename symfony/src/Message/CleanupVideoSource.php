<?php

/** Identifica la fuente cuya limpieza debe ejecutar el consumidor de mensajes. */

declare(strict_types=1);

namespace App\Message;

final readonly class CleanupVideoSource
{
    public function __construct(public string $jobPublicId) {}
}
