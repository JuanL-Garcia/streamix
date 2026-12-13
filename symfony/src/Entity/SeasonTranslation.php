<?php

namespace App\Entity;

use App\Repository\SeasonTranslationRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: SeasonTranslationRepository::class)]
#[ORM\UniqueConstraint(
    name: 'uniq_season_translation_locale', 
    fields: ['season', 'locale']
)]
#[ORM\UniqueConstraint(
    name: 'uniq_season_translation_slug_locale', 
    fields: ['locale', 'slug']
)]
#[ORM\UniqueConstraint(
    name: 'uniq_season_name_series_locale', 
    columns: ['series_id', 'locale', 'normalized_name']
)]
#[ORM\Index(
    name: 'idx_season_translation_locale', 
    fields: ['locale']
)]
#[ORM\Index(
    name: 'idx_season_translation_owner',
    columns: ['season_id', 'series_id']
)]
class SeasonTranslation
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(inversedBy: 'translations')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Season $season = null;

    #[ORM\Column(length: 35)]
    private ?string $locale = null;

    #[ORM\Column(length: 120)]
    private ?string $name = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $description = null;

    #[ORM\Column(length: 255)]
    private ?string $slug = null;

    /**
     * MySQL obtiene este valor de la temporada mediante triggers
     * y lo actualiza mediante la clave foránea en cascada.
     */
    #[ORM\Column(
        name: 'series_id',
        type: Types::INTEGER,
        nullable: false,
        insertable: false,
        updatable: false,
        options: ['default' => 0],
        generated: 'ALWAYS'
    )]
    private ?int $seriesId = null;

    /**
     * Columna calculada por MySQL para comprobar nombres duplicados.
     */
    #[ORM\Column(
        name: 'normalized_name',
        type: Types::STRING,
        length: 120,
        nullable: true,
        insertable: false,
        updatable: false,
        options: ['collation' => 'utf8mb4_0900_as_ci'],
        columnDefinition: 'VARCHAR(120) CHARACTER SET utf8mb4 '
            . 'COLLATE utf8mb4_0900_as_ci '
            . 'GENERATED ALWAYS AS (LOWER(TRIM(name))) STORED',
        generated: 'ALWAYS'
    )]
    private ?string $normalizedName = null;

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getSeason(): ?Season
    {
        return $this->season;
    }

    public function setSeason(?Season $season): static
    {
        $this->season = $season;

        return $this;
    }

    public function getLocale(): ?string
    {
        return $this->locale;
    }

    public function setLocale(string $locale): static
    {
        $this->locale = \App\Service\TranslationLocale::normalize($locale);

        return $this;
    }

    public function getName(): ?string
    {
        return $this->name;
    }

    public function setName(string $name): static
    {
        $this->name = $name;

        return $this;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setDescription(?string $description): static
    {
        $this->description = $description;

        return $this;
    }

    public function getSlug(): ?string
    {
        return $this->slug;
    }

    public function setSlug(string $slug): static
    {
        $this->slug = $slug;

        return $this;
    }
}
