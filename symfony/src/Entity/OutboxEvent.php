<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Evento durable a entregar después del commit. No depende por FK de contenido que pueda eliminarse. */
#[ORM\Entity]
#[ORM\UniqueConstraint(name: 'uniq_outbox_public', fields: ['publicId'])]
#[ORM\UniqueConstraint(name: 'uniq_outbox_deduplication', fields: ['deduplicationKey'])]
#[ORM\Index(name: 'idx_outbox_pending', fields: ['status', 'availableAt', 'id'])]
#[ORM\Index(name: 'idx_outbox_claim', fields: ['status', 'lockedUntil'])]
class OutboxEvent
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(type: 'string', length: 36, options: ['fixed' => true])]
    private string $publicId;

    #[ORM\Column(type: 'string', length: 120)]
    private string $eventType = '';

    #[ORM\Column(type: 'string', length: 20, options: ['default' => 'messenger'])]
    private string $destination = 'messenger';

    #[ORM\Column(type: 'string', nullable: true, length: 128)]
    private ?string $aggregateId = null;

    #[ORM\Column(type: 'string', nullable: true, length: 500)]
    private ?string $topic = null;

    #[ORM\Column(type: 'json')]
    private array $payload = [];

    #[ORM\Column(type: 'string', nullable: true, length: 190)]
    private ?string $deduplicationKey = null;

    #[ORM\Column(type: 'string', length: 20, options: ['default' => 'pending'])]
    private string $status = 'pending';

    #[ORM\Column(type: 'integer', options: ['default' => 0])]
    private int $attempts = 0;

    #[ORM\Column(type: 'string', nullable: true, length: 36, options: ['fixed' => true])]
    private ?string $claimToken = null;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $lockedUntil = null;

    #[ORM\Column(type: 'datetime_immutable')]
    private \DateTimeImmutable $availableAt;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $processedAt = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $lastError = null;

    #[ORM\Column(type: 'datetime_immutable')]
    private \DateTimeImmutable $createdAt;

    public function __construct()
    {
        $this->publicId = self::uuidV4();
        $this->createdAt = new \DateTimeImmutable();
        $this->availableAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPublicId(): string
    {
        return $this->publicId;
    }

    public function getEventType(): string
    {
        return $this->eventType;
    }

    public function setEventType(string $eventType): static
    {
        $this->eventType = $eventType;
        return $this;
    }

    public function getDestination(): string
    {
        return $this->destination;
    }

    public function setDestination(string $destination): static
    {
        $this->destination = $destination;
        return $this;
    }

    public function getAggregateId(): ?string
    {
        return $this->aggregateId;
    }

    public function setAggregateId(?string $aggregateId): static
    {
        $this->aggregateId = $aggregateId;
        return $this;
    }

    public function getTopic(): ?string
    {
        return $this->topic;
    }

    public function setTopic(?string $topic): static
    {
        $this->topic = $topic;
        return $this;
    }

    public function getPayload(): array
    {
        return $this->payload;
    }

    public function setPayload(array $payload): static
    {
        $this->payload = $payload;
        return $this;
    }

    public function getDeduplicationKey(): ?string
    {
        return $this->deduplicationKey;
    }

    public function setDeduplicationKey(?string $deduplicationKey): static
    {
        $this->deduplicationKey = $deduplicationKey;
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

    public function getAvailableAt(): \DateTimeImmutable
    {
        return $this->availableAt;
    }

    public function setAvailableAt(\DateTimeImmutable $availableAt): static
    {
        $this->availableAt = $availableAt;
        return $this;
    }

    public function getProcessedAt(): ?\DateTimeImmutable
    {
        return $this->processedAt;
    }

    public function setProcessedAt(?\DateTimeImmutable $processedAt): static
    {
        $this->processedAt = $processedAt;
        return $this;
    }

    public function getLastError(): ?string
    {
        return $this->lastError;
    }

    public function setLastError(?string $lastError): static
    {
        $this->lastError = $lastError;
        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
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
