<?php

namespace App\DTO\Seasons;

use Symfony\Component\Validator\Constraints as Assert;

/**
 * DTO para actualizaciones parciales de temporadas.
 * Los campos omitidos conservan su valor; el controlador distingue poster omitido de poster null.
 * Valida número, nombre, descripción y URL; la BD resuelve los conflictos de nombre y número por serie.
 */
class UpdateSeasonsDTO
{
    /*
    #[Assert\Length(min: 3, max: 120)]
    public ?string $name = null;
    */
    #[Assert\Range(min: 1, max: 999)]
    public ?int $seasonNumber = null;

    #[Assert\Length(max: 2000)]
    public ?string $description = null;

    #[Assert\Length(max: 500)]
    #[Assert\Url(requireTld: false, message: 'Poster must be a valid URL')]
    public ?string $poster = null;

    public ?bool $isPublished = null;

    #[Assert\Positive]
    public ?int $seriesId = null;
    #[Assert\All([new Assert\Type('array')])]
    public ?array $translations = null;
}
