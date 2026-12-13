<?php

/** Transporta los datos de un reclamo de trabajo para identificar qué ejecución puede procesarlo. */

declare(strict_types=1);

namespace App\DTO\Media;

final readonly class MediaJobClaim
{
    public function __construct(
        public string $jobPublicId,
        public string $sourcePublicId,
        public string $videoPublicId,
        public string $generation,
        public string $stage,
        public string $token,
        public ?int $trackId,
        public array $input,
    ) {}
}
