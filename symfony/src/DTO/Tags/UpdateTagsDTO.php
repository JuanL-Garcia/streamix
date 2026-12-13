<?php

/** Valida los campos que pueden modificarse en una etiqueta y sus traducciones. */

namespace App\DTO\Tags;

use Symfony\Component\Validator\Constraints as Assert;

class UpdateTagsDTO
{
    #[Assert\Length(
        min: 2,
        max: 100,
        minMessage: 'tag.name.min_length',
        maxMessage: 'tag.name.max_length',
    )]
    public ?string $name = null;

    #[Assert\Length(
        min: 1,
        max: 100,
        minMessage: 'tag.code.min_length',
        maxMessage: 'tag.code.max_length',
    )]
    public ?string $code = null;

    #[Assert\All([new Assert\Type(type: 'array', message: 'tag.translations.invalid')])]
    public ?array $translations = null;
}
