<?php

namespace App\Entity;

use App\Repository\VideoRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: VideoRepository::class)]
#[ORM\UniqueConstraint(name: 'uniq_video_public_id', fields: ['publicId'])]
#[ORM\UniqueConstraint(name: 'uniq_video_season_episode', fields: ['season', 'episodeNumber'])]
class Video
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    /** Identificador público UUID v4, independiente de títulos y ubicación. */
    #[ORM\Column(name: 'public_id', type: Types::STRING, length: 36, options: ['fixed' => true])]
    private string $publicId;

    #[ORM\Column(length: 500)]
    private ?string $filepath = null;

    #[ORM\Column]
    private ?int $duration = null;

    #[ORM\Column(nullable: true)]
    private ?int $introStart = null;

    #[ORM\Column(nullable: true)]
    private ?int $introEnd = null;

    #[ORM\Column(nullable: true)]
    private ?int $creditsStart = null;

    #[ORM\Column(nullable: true)]
    private ?int $creditsEnd = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $updatedAt = null;

    #[ORM\ManyToOne(inversedBy: 'videos')]
    #[ORM\JoinColumn(nullable: false)]
    private ?Season $season = null;

    /**
     * @var Collection<int, Tag>
     */
    #[ORM\ManyToMany(targetEntity: Tag::class, inversedBy: 'videos')]
    private Collection $tags;

    /**
     * @var Collection<int, Progress>
     */
    #[ORM\OneToMany(targetEntity: Progress::class, mappedBy: 'video', orphanRemoval: true)]
    private Collection $progress;

    /**
     * @var Collection<int, VideoTrack>
     */
    #[ORM\OneToMany(targetEntity: VideoTrack::class, mappedBy: 'video', cascade: ['persist', 'remove'], orphanRemoval: true)]
    private Collection $tracks;

    /**
     * @var Collection<int, UserVideoPreference>
     */
    #[ORM\OneToMany(targetEntity: UserVideoPreference::class, mappedBy: 'video', orphanRemoval: true)]
    private Collection $userPreferences;

    #[ORM\Column]
    private ?int $episodeNumber = null;

    #[ORM\Column(length: 500, nullable: true)]
    private ?string $thumbnail = null;

    #[ORM\OneToMany(mappedBy: 'video', targetEntity: VideoTranslation::class, cascade: ['persist', 'remove'], orphanRemoval: true)]
    private Collection $translations;

    public function __construct()
    {
        $this->publicId = self::generatePublicId();
        $this->translations = new ArrayCollection();
        $this->tags = new ArrayCollection();
        $this->progress = new ArrayCollection();
        $this->tracks = new ArrayCollection();
        $this->userPreferences = new ArrayCollection();
    }

    /** Devuelve el UUID público estable; no se admite su modificación. */
    public function getPublicId(): string
    {
        return $this->publicId;
    }

    /** Genera un UUID v4 con 122 bits aleatorios, sin dependencias adicionales. */
    private static function generatePublicId(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        $hex = bin2hex($bytes);

        return substr($hex, 0, 8).'-'.substr($hex, 8, 4).'-'.substr($hex, 12, 4)
            .'-'.substr($hex, 16, 4).'-'.substr($hex, 20, 12);
    }

    #[ORM\ManyToOne(targetEntity: VideoSource::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?VideoSource $currentSource = null;

    public function getCurrentSource(): ?VideoSource
    {
        return $this->currentSource;
    }

    public function setCurrentSource(?VideoSource $currentSource): static
    {
        $this->currentSource = $currentSource;
        return $this;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getFilepath(): ?string
    {
        return $this->filepath;
    }

    public function setFilepath(string $filepath): static
    {
        $this->filepath = $filepath;

        return $this;
    }

    public function getDuration(): ?int
    {
        return $this->duration;
    }

    public function setDuration(int $duration): static
    {
        $this->duration = $duration;

        return $this;
    }

    public function getIntroStart(): ?int
    {
        return $this->introStart;
    }

    public function setIntroStart(?int $introStart): static
    {
        $this->introStart = $introStart;

        return $this;
    }

    public function getIntroEnd(): ?int
    {
        return $this->introEnd;
    }

    public function setIntroEnd(?int $introEnd): static
    {
        $this->introEnd = $introEnd;

        return $this;
    }

    public function getCreditsStart(): ?int
    {
        return $this->creditsStart;
    }

    public function setCreditStart(?int $creditStart): static
    {
        $this->creditsStart = $creditStart;

        return $this;
    }

    public function getCreditsEnd(): ?int
    {
        return $this->creditsEnd;
    }

    public function setCreditsEnd(?int $creditsEnd): static
    {
        $this->creditsEnd = $creditsEnd;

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

    public function getSeason(): ?Season
    {
        return $this->season;
    }

    public function setSeason(?Season $season): static
    {
        $this->season = $season;

        return $this;
    }

    /**
     * @return Collection<int, Tag>
     */
    public function getTags(): Collection
    {
        return $this->tags;
    }

    public function addTag(Tag $tag): static
    {
        if (!$this->tags->contains($tag)) {
            $this->tags->add($tag);
        }

        return $this;
    }

    public function removeTag(Tag $tag): static
    {
        $this->tags->removeElement($tag);

        return $this;
    }

    /**
     * @return Collection<int, Progress>
     */
    public function getProgress(): Collection
    {
        return $this->progress;
    }

    public function addProgress(Progress $progress): static
    {
        if (!$this->progress->contains($progress)) {
            $this->progress->add($progress);
            $progress->setVideo($this);
        }

        return $this;
    }

    public function removeProgress(Progress $progress): static
    {
        if ($this->progress->removeElement($progress)) {
            // set the owning side to null (unless already changed)
            if ($progress->getVideo() === $this) {
                $progress->setVideo(null);
            }
        }

        return $this;
    }

    public function getEpisodeNumber(): ?int
    {
        return $this->episodeNumber;
    }

    public function setEpisodeNumber(int $episodeNumber): static
    {
        $this->episodeNumber = $episodeNumber;

        return $this;
    }

    public function getThumbnail(): ?string
    {
        return $this->thumbnail;
    }

    public function setThumbnail(?string $thumbnail): static
    {
        $this->thumbnail = $thumbnail;

        return $this;
    }

    /**
     * @return Collection<int, VideoTrack>
     */
    public function getTracks(): Collection
    {
        return $this->tracks;
    }

    public function addTrack(VideoTrack $track): static
    {
        if (!$this->tracks->contains($track)) {
            $this->tracks->add($track);
            $track->setVideo($this);
        }

        return $this;
    }

    public function removeTrack(VideoTrack $track): static
    {
        if ($this->tracks->removeElement($track) && $track->getVideo() === $this) {
            $track->setVideo(null);
        }

        return $this;
    }

    /**
     * @return Collection<int, UserVideoPreference>
     */
    public function getUserPreferences(): Collection
    {
        return $this->userPreferences;
    }

    public function getTranslations(): Collection { return $this->translations; }
    public function addTranslation(VideoTranslation $translation): static
    {
        if (!$this->translations->contains($translation)) {
            $this->translations->add($translation);
            $translation->setVideo($this);
        }
        return $this;
    }
    public function removeTranslation(VideoTranslation $translation): static
    {
        if ($this->translations->removeElement($translation) && $translation->getVideo() === $this) $translation->setVideo(null);
        return $this;
    }
    public function getTranslation(string $locale, string $defaultLocale = 'es'): ?VideoTranslation
    {
        return \App\Service\TranslationLocale::select($this->translations, $locale, $defaultLocale);
    }
    public function getAvailableLocales(): array
    {
        return array_values(array_map(fn(VideoTranslation $t) => $t->getLocale(), $this->translations->toArray()));
    }
}
