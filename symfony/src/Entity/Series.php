<?php

namespace App\Entity;

use App\Repository\SeriesRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

#[ORM\HasLifecycleCallbacks]
#[ORM\Entity(repositoryClass: SeriesRepository::class)]
class Series
{

    public const AGE_G = 0;
    public const AGE_PG = 7;
    public const AGE_PG_13 = 13;
    public const AGE_R = 17;
    public const AGE_NC17 = 18;

    private const AGE_LABELS = [
        self::AGE_G => 'G',
        self::AGE_PG => 'PG',
        self::AGE_PG_13 => 'PG-13',
        self::AGE_R => 'R',
        self::AGE_NC17 => 'NC-17'
    ];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column]
    private ?int $ageRating = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $updatedAt = null;

    /**
     * @var Collection<int, Season>
     */
    #[ORM\OneToMany(targetEntity: Season::class, mappedBy: 'series', orphanRemoval: true)]
    private Collection $seasons;

    #[ORM\Column(length: 500, nullable: true)]
    private ?string $poster = null;

    #[ORM\Column]
    private ?bool $isPublished = null;

    #[ORM\ManyToMany(targetEntity: Tag::class, inversedBy: 'series', cascade: ['persist'])]
    #[ORM\JoinTable(name: 'series_tag')]
    private Collection $tags;

    #[ORM\OneToMany(mappedBy: 'series', targetEntity: SeriesTagAggregated::class)]
    private Collection $aggregatedTags;

    /**
     * @var Collection<int, SeriesTranslation>
     */
    #[ORM\OneToMany(targetEntity: SeriesTranslation::class, mappedBy: 'series', cascade: ['persist', 'remove'], orphanRemoval: true)]
    private Collection $translations;

    /**
     * Constructor de la clase Series, inicializa las colecciones de temporadas y etiquetas.
     */
    public function __construct()
    {
        $this->seasons = new ArrayCollection();
        $this->tags = new ArrayCollection();
        $this->aggregatedTags = new ArrayCollection();
        $this->translations = new ArrayCollection();
    }

    /* Getters y setters para los atributos de la entidad, incluyendo métodos para gestionar las temporadas y etiquetas asociadas, así como para obtener la etiqueta de la clasificación por edad utilizando un array de constantes para mapear los valores con sus respectivas etiquetas. */
    public function getId(): ?int
    {
        return $this->id;
    }

    public function getAgeRating(): ?int
    {
        return $this->ageRating;
    }

    public function setAgeRating(int $ageRating): static
    {
        $this->ageRating = $ageRating;

        return $this;
    }

    public function getCreatedAt(): ?\DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function setCreatedAt(\DateTimeImmutable $createdAt): static
    {
        $this->createdAt = $createdAt;

        return $this;
    }

    public function getUpdatedAt(): ?\DateTimeImmutable
    {
        return $this->updatedAt;
    }

    public function setUpdatedAt(\DateTimeImmutable $updatedAt): static
    {
        $this->updatedAt = $updatedAt;

        return $this;
    }

    /**
     * @return Collection<int, Season>
     */
    public function getSeasons(): Collection
    {
        return $this->seasons;
    }

    public function addSeason(Season $season): static
    {
        if (!$this->seasons->contains($season)) {
            $this->seasons->add($season);
            $season->setSeries($this);
        }

        return $this;
    }

    public function removeSeason(Season $season): static
    {
        if ($this->seasons->removeElement($season)) {
            // set the owning side to null (unless already changed)
            if ($season->getSeries() === $this) {
                $season->setSeries(null);
            }
        }

        return $this;
    }

    public function getPoster(): ?string
    {
        return $this->poster;
    }

    public function setPoster(?string $poster): static
    {
        $this->poster = $poster;

        return $this;
    }

    public function isPublished(): ?bool
    {
        return $this->isPublished;
    }

    public function setIsPublished(bool $isPublished): static
    {
        $this->isPublished = $isPublished;

        return $this;
    }

    /**
     * Funcion que devuelve la etiqueta de la clasificacion por edad de una serie, utiliza un array de constantes para mapear los valores
     * de la clasificacion por edad con sus respectivas etiquetas.
     * @return string|null
     */
    public function getAgeRatingLabel(): ?string
    {
        return self::AGE_LABELS[$this->ageRating] ?? null;
    }

    public function addTag(Tag $tag): self
    {
        if (!$this->tags->contains($tag)) {
            $this->tags->add($tag);
            $tag->addSeries($this); // 🔥 sincroniza el otro lado
        }

        return $this;
    }

    public function removeTag(Tag $tag): self
    {
        if ($this->tags->removeElement($tag)) {
            $tag->removeSeries($this); // 🔥 sincroniza
        }

        return $this;
    }

    public function getTags(): Collection
    {
        return $this->tags;
    }

    public function getAggregatedTags(): Collection
    {
        return $this->aggregatedTags;
    }

    /**
     * @return Collection<int, SeriesTranslation>
     */
    public function getTranslations(): Collection
    {
        return $this->translations;
    }

    public function addTranslation(SeriesTranslation $translation): static
    {
        if (!$this->translations->contains($translation)) {
            $this->translations->add($translation);
            $translation->setSeries($this);
        }

        return $this;
    }

    public function removeTranslation(SeriesTranslation $translation): static
    {
        if ($this->translations->removeElement($translation) && $translation->getSeries() === $this) {
            $translation->setSeries(null);
        }

        return $this;
    }

    public function getTranslation(string $locale, string $defaultLocale = 'es'): ?SeriesTranslation
    {
        return \App\Service\TranslationLocale::select($this->translations, $locale, $defaultLocale);
    }

    public function getLocalizedTitle(string $locale, string $defaultLocale = 'es'): ?string
    {
        return $this->getTranslation($locale, $defaultLocale)?->getTitle();
    }

    public function getLocalizedDescription(string $locale, string $defaultLocale = 'es'): ?string
    {
        return $this->getTranslation($locale, $defaultLocale)?->getDescription();
    }

    public function getLocalizedSlug(string $locale, string $defaultLocale = 'es'): ?string
    {
        return $this->getTranslation($locale, $defaultLocale)?->getSlug();
    }

    public function getAvailableLocales(): array
    {
        return array_values(array_map(
            fn(SeriesTranslation $translation) => $translation->getLocale(),
            $this->translations->toArray()
        ));
    }

    #[ORM\PrePersist]
    public function setCreatedAndUpdatedAt(): void
    {
        $now = new \DateTimeImmutable();

        if ($this->createdAt === null) {
            $this->createdAt = $now;
        }

        if ($this->updatedAt === null) {
            $this->updatedAt = $now;
        }
    }

    #[ORM\PreUpdate]
    public function setUpdatedAtValue(): void
    {
        $this->updatedAt = new \DateTimeImmutable();
    }
}
