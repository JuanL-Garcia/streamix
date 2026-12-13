<?php

/** Representa la entrada de etiquetas que valida el flujo administrativo. */

namespace App\DTO\Tags;

use Symfony\Component\Validator\Constraints as Assert;

class TagInputDTO
{
    #[Assert\NotBlank(message: 'tag.slug.not_blank')]
    #[Assert\Length(
        min: 3,
        max: 100,
        minMessage: 'tag.slug.min_length',
        maxMessage: 'tag.slug.max_length',
    )]
    public ?string $slug = null;
}
