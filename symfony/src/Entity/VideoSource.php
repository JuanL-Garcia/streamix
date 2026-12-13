<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Versión inmutable del archivo original. Estados y reclamos serán gestionados por el worker. */
#[ORM\Entity]
#[ORM\UniqueConstraint(name: 'uniq_video_source_public', fields: ['publicId'])]
#[ORM\UniqueConstraint(name: 'uniq_video_source_version', fields: ['video', 'version'])]
#[ORM\Index(name: 'idx_video_source_work', fields: ['status', 'lockedUntil'])]
class VideoSource
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(type: 'string', length: 36, options: ['fixed' => true])]
    private string $publicId;

    #[ORM\ManyToOne(targetEntity: Video::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Video $video = null;

    #[ORM\Column(type: 'integer')]
    private int $version = 1;

    #[ORM\Column(type: 'string', length: 500)]
    private string $storageKey = '';

    #[ORM\Column(type: 'string', length: 255)]
    private string $originalFilename = '';

    #[ORM\Column(type: 'bigint', nullable: true)]
    private ?int $sizeBytes = null;

    #[ORM\Column(type: 'string', nullable: true, length: 64, options: ['fixed' => true])]
    private ?string $sha256 = null;

    #[ORM\Column(type: 'string', length: 20, options: ['default' => 'uploaded'])]
    private string $status = 'uploaded';

    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $probeMetadata = null;

    #[ORM\Column(type: 'float', nullable: true)]
    private ?float $durationSeconds = null;

    #[ORM\Column(type: 'string', nullable: true, length: 500)]
    private ?string $playbackStorageKey = null;

    #[ORM\Column(type: 'string', nullable: true, length: 120)]
    private ?string $errorCode = null;

    #[ORM\Column(type: 'integer', options: ['default' => 0])]
    private int $attempts = 0;

    #[ORM\Column(type: 'string', nullable: true, length: 36, options: ['fixed' => true])]
    private ?string $claimToken = null;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $lockedUntil = null;

    #[ORM\Column(type: 'datetime_immutable')]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: 'datetime_immutable')]
    private \DateTimeImmutable $updatedAt;

    #[ORM\Column(type:'string', length: 36, nullable: true, options:['fixed' => true])]
    private ?string $processingGeneration = null;

    public function __construct()
    {
        $this->publicId = self::uuidV4();
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPublicId(): string
    {
        return $this->publicId;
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

    public function getVersion(): int
    {
        return $this->version;
    }

    public function setVersion(int $version): static
    {
        $this->version = $version;
        return $this;
    }

    public function getStorageKey(): string
    {
        return $this->storageKey;
    }

    public function setStorageKey(string $storageKey): static
    {
        $this->storageKey = $storageKey;
        return $this;
    }

    public function getOriginalFilename(): string
    {
        return $this->originalFilename;
    }

    public function setOriginalFilename(string $originalFilename): static
    {
        $this->originalFilename = $originalFilename;
        return $this;
    }

    public function getSizeBytes(): ?int
    {
        return $this->sizeBytes;
    }

    public function setSizeBytes(?int $sizeBytes): static
    {
        $this->sizeBytes = $sizeBytes;
        return $this;
    }

    public function getSha256(): ?string
    {
        return $this->sha256;
    }

    public function setSha256(?string $sha256): static
    {
        $this->sha256 = $sha256;
        return $this;
    }

    public function getStatus(): string
    {
        return $this->status;
    }

    public function setStatus(string $status): static
    {
        $this->status = $status;
        return $this;
    }

    public function getProbeMetadata(): ?array
    {
        return $this->probeMetadata;
    }

    public function setProbeMetadata(?array $probeMetadata): static
    {
        $this->probeMetadata = $probeMetadata;
        return $this;
    }

    public function getDurationSeconds(): ?float
    {
        return $this->durationSeconds;
    }

    public function setDurationSeconds(?float $durationSeconds): static
    {
        $this->durationSeconds = $durationSeconds;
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

    public function getErrorCode(): ?string
    {
        return $this->errorCode;
    }

    public function setErrorCode(?string $errorCode): static
    {
        $this->errorCode = $errorCode;
        return $this;
    }

    public function getAttempts(): int
    {
        return $this->attempts;
    }

    public function setAttempts(int $attempts): static
    {
        $this->attempts = $attempts;
        return $this;
    }

    public function getClaimToken(): ?string
    {
        return $this->claimToken;
    }

    public function setClaimToken(?string $claimToken): static
    {
        $this->claimToken = $claimToken;
        return $this;
    }

    public function getLockedUntil(): ?\DateTimeImmutable
    {
        return $this->lockedUntil;
    }

    public function setLockedUntil(?\DateTimeImmutable $lockedUntil): static
    {
        $this->lockedUntil = $lockedUntil;
        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }

    public function setUpdatedAt(\DateTimeImmutable $updatedAt): static
    {
        $this->updatedAt = $updatedAt;
        return $this;
    }

    public function getProcessingGeneration(): ?string
    {
        return $this->processingGeneration;
    }

    public function setProcessingGeneration(?string $processingGeneration): static
    {
        $this->processingGeneration = $processingGeneration;
        return $this;
    }

    /** Genera el UUID v4 estable de esta entidad. */
    private static function uuidV4(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        $hex = bin2hex($bytes);
        return substr($hex, 0, 8).'-'.substr($hex, 8, 4).'-'.substr($hex, 12, 4)
            .'-'.substr($hex, 16, 4).'-'.substr($hex, 20, 12);
    }
}
