<?php

/** Identifica la fuente de la que debe extraerse el contenido para su procesamiento. */

declare(strict_types=1);

namespace App\Message;

final readonly class ExtractVideoSource
{
    public function __construct(public string $jobPublicId) {}
}
