<?php

namespace App\DTO\Series;

use Symfony\Component\Validator\Constraints as Assert;

/**
 * Clase DTO (Data Transfer Object) utilizada para transferir los datos necesarios para crear una nueva serie.
 * Contiene propiedades que representan los campos requeridos para crear una serie, como el titulo, la descripcion,
 * la clasificacion por edad, el poster y si la serie esta publicada o no. Cada propiedad tiene validaciones
 * utilizando las anotaciones de Symfony Validator para asegurar que los datos recibidos sean validos antes de ser procesados.
 */
class CreateSeriesDTO
{
    public const AGE_G = 0;
    public const AGE_PG = 7;
    public const AGE_PG_13 = 13;
    public const AGE_R = 17;
    public const AGE_NC17 = 18;

    #[Assert\NotBlank(message: 'Title is required')]
    #[Assert\Length(min: 3, max: 255)]
    public ?string $title = null;

    #[Assert\Length(max: 2000)]
    public ?string $description = null;

    #[Assert\Choice(
        choices: [
            self::AGE_G,
            self::AGE_PG,
            self::AGE_PG_13,
            self::AGE_R,
            self::AGE_NC17
        ],
        message: 'Age rating must be one of the following values: G, PG, PG-13, R, NC-17'
    )]
    //public ?int $age_rating = self::AGE_G;
    public ?int $ageRating = self::AGE_PG_13;

    #[Assert\Url(requireTld: false, message: 'Poster must be a valid URL')]
    public ?string $poster = null;

    //public bool $is_published = false;
    public bool $isPublished = false;

    #[Assert\All([
        new Assert\Type(type: 'string', message: 'series.tags.invalid')
    ])]
    public array $tags = [];

    #[Assert\All([
        new Assert\Type(type: 'array', message: 'series.translations.invalid')
    ])]
    public array $translations = [];

}
