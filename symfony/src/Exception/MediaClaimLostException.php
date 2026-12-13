<?php

/** Interrumpe una ejecución que perdió el reclamo y ya no debe confirmar resultados. */

declare(strict_types=1);

namespace App\Exception;

final class MediaClaimLostException extends \RuntimeException
{
    public function __construct()
    {
        parent::__construct('media.claim_lost');
    }
}
