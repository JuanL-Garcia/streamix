<?php

/** Valida el archivo original y limita su tamaño antes de almacenarlo. */

declare(strict_types=1);

namespace App\DTO\Videos;

use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Validator\Constraints as Assert;

final class CreateVideoSourceDTO
{
    public const MAX_BYTES = 20 * 1024 * 1024 * 1024;

    #[Assert\NotNull]
    #[Assert\File(maxSize: self::MAX_BYTES, filenameMaxLength: 255, filenameCharset: 'UTF-8')]
    public ?UploadedFile $file = null;
}
