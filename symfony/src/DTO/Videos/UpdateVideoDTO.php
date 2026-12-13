<?php

/** Define los cambios admitidos al editar un episodio y sus restricciones de entrada. */

namespace App\DTO\Videos;
use Symfony\Component\Validator\Constraints as Assert;
class UpdateVideoDTO
{
    #[Assert\Length(min: 1, max: 255)]
    public ?string $title = null;

    #[Assert\Length(max: 2000)]
    public ?string $description = null;

    #[Assert\Positive]
    public ?int $seasonId = null;

    #[Assert\Positive]
    public ?int $episodeNumber = null;

    #[Assert\NotBlank(allowNull: true, normalizer: 'trim')]
    #[Assert\Length(min: 1, max: 500)]
    public ?string $filepath = null;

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
