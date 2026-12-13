<?php

declare(strict_types = 1);

namespace App\Message;

final readonly class ProbeVideoSource
{
    public function __construct(public string $sourcePublicId,)
    {
        //...
    }
}