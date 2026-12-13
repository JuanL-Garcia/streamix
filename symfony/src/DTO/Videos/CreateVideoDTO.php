<?php

/** Define los datos y restricciones de entrada para crear un episodio. */

namespace App\DTO\Videos;
use Symfony\Component\Validator\Constraints as Assert;
class CreateVideoDTO
{
    #[Assert\NotNull]
    #[Assert\Length(min: 1, max: 255)]
    public ?string $title = null;

    #[Assert\Length(max: 2000)]
    public ?string $description = null;

    #[Assert\NotNull]
    #[Assert\Positive]
    public ?int $seasonId = null;

    #[Assert\NotNull]
    #[Assert\Positive]
    public ?int $episodeNumber = null;

    #[Assert\NotNull]
    #[Assert\NotBlank(normalizer: 'trim')]
    #[Assert\Length(min: 1, max: 500)]
    public ?string $filepath = null;

    #[Assert\NotNull]
    #[Assert\PositiveOrZero]
    public ?int $duration = null;

    #[Assert\Length(max: 500)]
    public ?string $thumbnail = null;

    #[Assert\PositiveOrZero]
    public ?int $introStart = null;
    #[Assert\PositiveOrZero]
    public ?int $introEnd = null;
    #[Assert\PositiveOrZero]
    public ?int $creditsStart = null;
    #[Assert\PositiveOrZero]
    public ?int $creditsEnd = null;

    #[Assert\All([new Assert\Type('array')])]
    public ?array $translations = null;
}
