<?php

/** Señala que una salida ya existe para evitar reemplazar resultados publicados sin control. */

declare(strict_types=1);

namespace App\Exception;

final class MediaOutputAlreadyExistsException extends \RuntimeException
{
    public function __construct()
    {
        parent::__construct('media.output_already_exists');
    }
}
