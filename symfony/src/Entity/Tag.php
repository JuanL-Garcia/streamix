<?php

namespace App\Entity;

use App\Repository\TagRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;

#[ORM\HasLifecycleCallbacks]
#[ORM\Entity(repositoryClass: TagRepository::class)]
class Tag
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 100, unique: true)]
    private ?string $code = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $updatedAt = null;

    /**
     * @var Collection<int, Video>
     */
    #[ORM\ManyToMany(targetEntity: Video::class, mappedBy: 'tags')]
    private Collection $videos;

    #[ORM\ManyToMany(targetEntity: Series::class, mappedBy: 'tags')]
    private Collection $series;

    /**
     * @var Collection<int, TagTranslation>
     */
    #[ORM\OneToMany(targetEntity: TagTranslation::class, mappedBy: 'tag', cascade: ['persist', 'remove'], orphanRemoval: true)]
    private Collection $translations;

    /**
     * Constructor de la clase Tag, inicializa las colecciones de videos y series.
     */
    public function __construct()
    {
        $this->videos = new ArrayCollection();
        $this->series = new ArrayCollection();
        $this->translations = new ArrayCollection();
    }

    /* Getters y setters para los atributos de la entidad, incluyendo métodos para gestionar los videos y series asociados. */
    public function getId(): ?int
    {
        return $this->id;
    }

    public function getCode(): ?string
    {
        return $this->code;
    }

    public function setCode(?string $code): static
    {
        $this->code = $code;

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
     * @return Collection<int, Video>
     */
    public function getVideos(): Collection
    {
        return $this->videos;
    }

    public function addVideo(Video $video): static
    {
        if (!$this->videos->contains($video)) {
            $this->videos->add($video);
            $video->addTag($this);
        }

        return $this;
    }

    public function removeVideo(Video $video): static
    {
        if ($this->videos->removeElement($video)) {
            $video->removeTag($this);
        }

        return $this;
    }

    public function addSeries(Series $series): self
    {
        if (!$this->series->contains($series)) {
            $this->series->add($series);
        }

        return $this;
    }

    public function removeSeries(Series $series): self
    {
        $this->series->removeElement($series);

        return $this;
    }

    public function getSeries(): Collection
    {
        return $this->series;
    }

    /**
     * @return Collection<int, TagTranslation>
     */
    public function getTranslations(): Collection
    {
        return $this->translations;
    }

    public function addTranslation(TagTranslation $translation): static
    {
        if (!$this->translations->contains($translation)) {
            $this->translations->add($translation);
            $translation->setTag($this);
        }

        return $this;
    }

    public function removeTranslation(TagTranslation $translation): static
    {
        if ($this->translations->removeElement($translation) && $translation->getTag() === $this) {
            $translation->setTag(null);
        }

        return $this;
    }

    public function getTranslation(string $locale, string $defaultLocale = 'es'): ?TagTranslation
    {
        return \App\Service\TranslationLocale::select($this->translations, $locale, $defaultLocale);
    }

    public function getLocalizedName(string $locale, string $defaultLocale = 'es'): ?string
    {
        return $this->getTranslation($locale, $defaultLocale)?->getName();
    }

    public function getLocalizedSlug(string $locale, string $defaultLocale = 'es'): ?string
    {
        return $this->getTranslation($locale, $defaultLocale)?->getSlug();
    }

    public function getAvailableLocales(): array
    {
        return array_values(array_map(
            fn(TagTranslation $translation) => $translation->getLocale(),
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
