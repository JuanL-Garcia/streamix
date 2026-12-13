<?php

namespace App\DTO\Series;

use Symfony\Component\Validator\Constraints as Assert;

class UpdateSeriesDTO
{
    #[Assert\Length(min: 3, max: 255)]
    public ?string $title = null;

    #[Assert\Length(max: 2000)]
    public ?string $description = null;

    #[Assert\Choice(
        choices: [
            CreateSeriesDTO::AGE_G,
            CreateSeriesDTO::AGE_PG,
            CreateSeriesDTO::AGE_PG_13,
            CreateSeriesDTO::AGE_R,
            CreateSeriesDTO::AGE_NC17
        ]
    )]
    //public ?int $age_rating = null;
    public ?int $ageRating = null;

    #[Assert\Url(requireTld: false, message: 'Poster must be a valid URL')]
    public ?string $poster = null;

    //public ?bool $is_published = null;
    public ?bool $isPublished = null;

    #[Assert\All([
        new Assert\Type(type: 'string', message: 'series.tags.invalid')
    ])]
    public ?array $tags = null;

    #[Assert\All([
        new Assert\Type(type: 'array', message: 'series.translations.invalid')
    ])]
    public ?array $translations = null;
}
