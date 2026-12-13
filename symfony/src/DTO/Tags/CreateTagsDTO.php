<?php

namespace App\DTO\Tags;

use Symfony\Component\Validator\Constraints as Assert;

/**
 * Clase DTO (Data Transfer Object) utilizada para transferir los datos necesarios para crear una nueva serie.
 * Contiene propiedades que representan los campos requeridos para crear una serie, como el titulo, la descripcion,
 * la clasificacion por edad, el poster y si la serie esta publicada o no. Cada propiedad tiene validaciones
 * utilizando las anotaciones de Symfony Validator para asegurar que los datos recibidos sean validos antes de ser procesados.
 */
class CreateTagsDTO
{
    #[Assert\NotBlank(message: 'tag.name.required')]
    #[Assert\Length(
        min: 1,
        max: 100,
        minMessage: 'tag.name.min_length',
        maxMessage: 'tag.name.max_length'
    )]
    public ?string $name = null;

    #[Assert\Length(
        min: 1,
        max: 100,
        minMessage: 'tag.code.min_length',
        maxMessage: 'tag.code.max_length'
    )]
    public ?string $code = null;

    #[Assert\All([
        new Assert\Type(type: 'array', message: 'tag.translations.invalid')
    ])]
    public array $translations = [];
}
