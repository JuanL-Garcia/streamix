<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Trabajo durable de procesamiento o limpieza.
 * Los identificadores son escalares: el trabajo sobrevive al borrado del contenido.
 */
#[ORM\Entity]
#[ORM\Table(name: 'media_job')]
#[ORM\UniqueConstraint(name: 'uniq_media_job_public', fields: ['publicId'])]
#[ORM\UniqueConstraint(name: 'uniq_media_job_deduplication', fields: ['deduplicationKey'])]
#[ORM\Index(name: 'idx_media_job_pending', fields: ['status', 'lockedUntil'])]
#[ORM\Index(name: 'idx_media_job_source', fields: ['sourcePublicId', 'status'])]
#[ORM\Index(name: 'idx_media_job_available', fields: ['status', 'availableAt'])]
class MediaJob
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column(type: Types::BIGINT)]
    private ?int $id = null;

    #[ORM\Column(length: 36, options: ['fixed' => true])]
    private string $publicId;

    #[ORM\Column(length: 36, options: ['fixed' => true])]
    private string $sourcePublicId = '';

    #[ORM\Column(length: 36, options: ['fixed' => true])]
    private string $videoPublicId = '';

    #[ORM\Column(nullable: true)]
    private ?int $trackId = null;

    #[ORM\Column(length: 30)]
    private string $stage = '';

    #[ORM\Column(length: 20, options: ['default' => 'pending'])]
    private string $status = 'pending';

    #[ORM\Column(type: Types::JSON)]
    private array $inputMetadata = [];

    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $outputMetadata = null;

    #[ORM\Column(length: 190)]
    private string $deduplicationKey = '';

    #[ORM\Column(options: ['default' => 0])]
    private int $attempts = 0;

    #[ORM\Column(length: 36, nullable: true, options: ['fixed' => true])]
    private ?string $claimToken = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $lockedUntil = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $heartbeatAt = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $errorCode = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $updatedAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $finishedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $availableAt = null;

    public function __construct()
    {
        $this->publicId = self::uuidV4();
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = $this->createdAt;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPublicId(): string
    {
        return $this->publicId;
    }

    public function getSourcePublicId(): string
    {
        return $this->sourcePublicId;
    }

    public function setSourcePublicId(string $sourcePublicId): static
    {
        $this->sourcePublicId = $sourcePublicId;

        return $this;
    }

    public function getVideoPublicId(): string
    {
        return $this->videoPublicId;
    }

    public function setVideoPublicId(string $videoPublicId): static
    {
        $this->videoPublicId = $videoPublicId;

        return $this;
    }

    public function getTrackId(): ?int
    {
        return $this->trackId;
    }

    public function setTrackId(?int $trackId): static
    {
        $this->trackId = $trackId;

        return $this;
    }

    public function getStage(): string
    {
        return $this->stage;
    }

    public function setStage(string $stage): static
    {
        $this->stage = $stage;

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

    public function getInputMetadata(): array
    {
        return $this->inputMetadata;
    }

    public function setInputMetadata(array $inputMetadata): static
    {
        $this->inputMetadata = $inputMetadata;

        return $this;
    }

    public function getOutputMetadata(): ?array
    {
        return $this->outputMetadata;
    }

    public function setOutputMetadata(?array $outputMetadata): static
    {
        $this->outputMetadata = $outputMetadata;

        return $this;
    }

    public function getDeduplicationKey(): string
    {
        return $this->deduplicationKey;
    }

    public function setDeduplicationKey(string $deduplicationKey): static
    {
        $this->deduplicationKey = $deduplicationKey;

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

    public function getHeartbeatAt(): ?\DateTimeImmutable
    {
        return $this->heartbeatAt;
    }

    public function setHeartbeatAt(?\DateTimeImmutable $heartbeatAt): static
    {
        $this->heartbeatAt = $heartbeatAt;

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

    public function getFinishedAt(): ?\DateTimeImmutable
    {
        return $this->finishedAt;
    }

    public function setFinishedAt(?\DateTimeImmutable $finishedAt): static
    {
        $this->finishedAt = $finishedAt;

        return $this;
    }

    public function getAvailableAt(): ?\DateTimeImmutable
    {
        return $this->availableAt;
    }

    public function setAvailableAt(?\DateTimeImmutable $availableAt): static
    {
        $this->availableAt = $availableAt;

        return $this;
    }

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
