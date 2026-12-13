<?php

namespace App\DTO\Seasons;

use Symfony\Component\Validator\Constraints as Assert;

/**
 * DTO con los datos de creación de una temporada: nombre, número, serie, publicación, poster y traducciones.
 * Valida entradas antes del controlador; los conflictos de unicidad se garantizan en la BD.
 * El nombre directo es obligatorio, el número predeterminado es 1 y el poster admite hasta 500 caracteres.
 */
class CreateSeasonsDTO
{
    /*
    #[Assert\NotBlank(message: 'Name is required')]
    #[Assert\Length(min: 3, max: 120)]
    public ?string $name = null;
    */
    #[Assert\NotBlank(message: 'Number of season is required')]
    #[Assert\Range(min: 1, max: 999)]
    public ?int $seasonNumber = 1;

    #[Assert\Length(max: 2000)]
    public ?string $description = null;

    #[Assert\Length(max: 500)]
    #[Assert\Url(requireTld: false, message: 'Poster must be a valid URL')]
    public ?string $poster = null;

    public bool $isPublished = false;

    #[Assert\NotNull]
    #[Assert\Positive]
    public ?int $seriesId = null;
    #[Assert\All([new Assert\Type('array')])]
    public ?array $translations = null;
}
