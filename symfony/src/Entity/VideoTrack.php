<?php

/** Persiste los metadatos y el estado de procesamiento de una pista de audio o subtítulos. */

namespace App\Entity;

use App\Repository\VideoTrackRepository;
use Doctrine\ORM\Mapping as ORM;

#[ORM\HasLifecycleCallbacks]
#[ORM\Entity(repositoryClass: VideoTrackRepository::class)]
#[ORM\Index(name: 'idx_video_track_video', fields: ['video'])]
#[ORM\Index(name: 'idx_video_track_locale', fields: ['locale'])]
#[ORM\UniqueConstraint(name: 'uniq_video_track_source_stream', fields: ['source', 'trackIndex'])]
class VideoTrack
{
    public const TYPE_AUDIO = 'audio';
    public const TYPE_SUBTITLE = 'subtitle';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(inversedBy: 'tracks')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Video $video = null;

    #[ORM\Column(length: 20)]
    private ?string $type = null;

    #[ORM\Column(length: 35)]
    private ?string $locale = null;

    #[ORM\Column(length: 120)]
    private ?string $label = null;

    #[ORM\Column(length: 50, nullable: true)]
    private ?string $codec = null;

    #[ORM\Column]
    private bool $isDefault = false;

    #[ORM\Column]
    private bool $isForced = false;

    #[ORM\Column(nullable: true)]
    private ?int $trackIndex = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $updatedAt = null;

    #[ORM\ManyToOne(targetEntity: VideoSource::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?VideoSource $source = null;

    #[ORM\Column(type: 'string', length: 20, options: ['default' => 'legacy'])]
    private string $origin = 'legacy';

    #[ORM\Column(type: 'string', length: 20, options: ['default' => 'pending'])]
    private string $processingStatus = 'pending';

    #[ORM\Column(type: 'string', nullable: true, length: 500)]
    private ?string $originalStorageKey = null;

    #[ORM\Column(type: 'string', nullable: true, length: 500)]
    private ?string $playbackStorageKey = null;

    #[ORM\Column(type: 'string', nullable: true, length: 35)]
    private ?string $detectedLanguage = null;

    #[ORM\Column(type: 'string', nullable: true, length: 255)]
    private ?string $detectedLabel = null;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    private bool $sourceDefault = false;

    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    private bool $sourceForced = false;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $channels = null;

    #[ORM\Column(type: 'string', nullable: true, length: 120)]
    private ?string $channelLayout = null;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $sampleRate = null;

    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $metadataOverrides = null;

    #[ORM\Column(type: 'string', nullable: true, length: 120)]
    private ?string $processingError = null;

    public function getSource(): ?VideoSource
    {
        return $this->source;
    }

    public function setSource(?VideoSource $source): static
    {
        $this->source = $source;
        return $this;
    }

    public function getOrigin(): string
    {
        return $this->origin;
    }

    public function setOrigin(string $origin): static
    {
        $this->origin = $origin;
        return $this;
    }

    public function getProcessingStatus(): string
    {
        return $this->processingStatus;
    }

    public function setProcessingStatus(string $processingStatus): static
    {
        $this->processingStatus = $processingStatus;
        return $this;
    }

    public function getOriginalStorageKey(): ?string
    {
        return $this->originalStorageKey;
    }

    public function setOriginalStorageKey(?string $originalStorageKey): static
    {
        $this->originalStorageKey = $originalStorageKey;
        return $this;
    }

    public function getPlaybackStorageKey(): ?string
    {
        return $this->playbackStorageKey;
    }

    public function setPlaybackStorageKey(?string $playbackStorageKey): static
    {
        $this->playbackStorageKey = $playbackStorageKey;
        return $this;
    }

    public function getDetectedLanguage(): ?string
    {
        return $this->detectedLanguage;
    }

    public function setDetectedLanguage(?string $detectedLanguage): static
    {
        $this->detectedLanguage = $detectedLanguage;
        return $this;
    }

    public function getDetectedLabel(): ?string
    {
        return $this->detectedLabel;
    }

    public function setDetectedLabel(?string $detectedLabel): static
    {
        $this->detectedLabel = $detectedLabel;
        return $this;
    }

    public function getSourceDefault(): bool
    {
        return $this->sourceDefault;
    }

    public function setSourceDefault(bool $sourceDefault): static
    {
        $this->sourceDefault = $sourceDefault;
        return $this;
    }

    public function getSourceForced(): bool
    {
        return $this->sourceForced;
    }

    public function setSourceForced(bool $sourceForced): static
    {
        $this->sourceForced = $sourceForced;
        return $this;
    }

    public function getChannels(): ?int
    {
        return $this->channels;
    }

    public function setChannels(?int $channels): static
    {
        $this->channels = $channels;
        return $this;
    }

    public function getChannelLayout(): ?string
    {
        return $this->channelLayout;
    }

    public function setChannelLayout(?string $channelLayout): static
    {
        $this->channelLayout = $channelLayout;
        return $this;
    }

    public function getSampleRate(): ?int
    {
        return $this->sampleRate;
    }

    public function setSampleRate(?int $sampleRate): static
    {
        $this->sampleRate = $sampleRate;
        return $this;
    }

    public function getMetadataOverrides(): ?array
    {
        return $this->metadataOverrides;
    }

    public function setMetadataOverrides(?array $metadataOverrides): static
    {
        $this->metadataOverrides = $metadataOverrides;
        return $this;
    }

    public function getProcessingError(): ?string
    {
        return $this->processingError;
    }

    public function setProcessingError(?string $processingError): static
    {
        $this->processingError = $processingError;
        return $this;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getVideo(): ?Video
    {
        return $this->video;
    }

    public function setVideo(?Video $video): static
    {
        $this->video = $video;

        return $this;
    }

    public function getType(): ?string
    {
        return $this->type;
    }

    public function setType(string $type): static
    {
        if (!in_array($type, [self::TYPE_AUDIO, self::TYPE_SUBTITLE], true)) {
            throw new \InvalidArgumentException('video_track.type.invalid');
        }

        $this->type = $type;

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

    public function getLabel(): ?string
    {
        return $this->label;
    }

    public function setLabel(string $label): static
    {
        $this->label = $label;

        return $this;
    }

    public function getCodec(): ?string
    {
        return $this->codec;
    }

    public function setCodec(?string $codec): static
    {
        $this->codec = $codec;

        return $this;
    }

    public function isDefault(): bool
    {
        return $this->isDefault;
    }

    public function setIsDefault(bool $isDefault): static
    {
        $this->isDefault = $isDefault;

        return $this;
    }

    public function isForced(): bool
    {
        return $this->isForced;
    }

    public function setIsForced(bool $isForced): static
    {
        $this->isForced = $isForced;

        return $this;
    }

    public function getTrackIndex(): ?int
    {
        return $this->trackIndex;
    }

    public function setTrackIndex(?int $trackIndex): static
    {
        $this->trackIndex = $trackIndex;

        return $this;
    }

    public function getCreatedAt(): ?\DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getUpdatedAt(): ?\DateTimeImmutable
    {
        return $this->updatedAt;
    }

    #[ORM\PrePersist]
    public function setCreatedAndUpdatedAt(): void
    {
        $now = new \DateTimeImmutable();
        $this->createdAt ??= $now;
        $this->updatedAt ??= $now;
    }

    #[ORM\PreUpdate]
    public function setUpdatedAtValue(): void
    {
        $this->updatedAt = new \DateTimeImmutable();
    }
}
