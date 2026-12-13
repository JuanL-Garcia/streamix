<?php

/** Persiste la posición y el estado de reproducción de un usuario para un video. */

namespace App\Entity;

use App\Repository\ProgressRepository;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: ProgressRepository::class)]
#[ORM\UniqueConstraint(name: 'uniq_progress_user_video', fields: ['user', 'video'])]
#[ORM\Index(name: 'idx_progress_continue', fields: ['user', 'completed', 'updatedAt'])]
class Progress
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column]
    private ?int $progressSeconds = null;

    #[ORM\Column]
    private ?bool $completed = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $updatedAt = null;

    #[ORM\ManyToOne(inversedBy: 'progress')]
    #[ORM\JoinColumn(nullable: false)]
    private ?User $user = null;

    #[ORM\ManyToOne(inversedBy: 'progress')]
    #[ORM\JoinColumn(nullable: false)]
    private ?Video $video = null;

    #[ORM\Column(type: 'bigint', options: ['default' => 0])]
    private int $revision = 0;

    #[ORM\ManyToOne(targetEntity: PlaybackSession::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?PlaybackSession $lastSession = null;

    public function getRevision(): int
    {
        return $this->revision;
    }

    public function setRevision(int $revision): static
    {
        $this->revision = $revision;
        return $this;
    }

    public function getLastSession(): ?PlaybackSession
    {
        return $this->lastSession;
    }

    public function setLastSession(?PlaybackSession $lastSession): static
    {
        $this->lastSession = $lastSession;
        return $this;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getProgressSeconds(): ?int
    {
        return $this->progressSeconds;
    }

    public function setProgressSeconds(int $progressSeconds): static
    {
        $this->progressSeconds = $progressSeconds;

        return $this;
    }

    public function isCompleted(): ?bool
    {
        return $this->completed;
    }

    public function setCompleted(bool $completed): static
    {
        $this->completed = $completed;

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

    public function getUser(): ?User
    {
        return $this->user;
    }

    public function setUser(?User $user): static
    {
        $this->user = $user;

        return $this;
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
}
