<?php

/** Conserva las pistas y la preferencia de subtítulos elegidas por el usuario para un video. */

namespace App\Entity;

use App\Repository\UserVideoPreferenceRepository;
use Doctrine\ORM\Mapping as ORM;

#[ORM\HasLifecycleCallbacks]
#[ORM\Entity(repositoryClass: UserVideoPreferenceRepository::class)]
#[ORM\UniqueConstraint(name: 'uniq_user_video_preference', fields: ['user', 'video'])]
#[ORM\Index(name: 'idx_user_video_preference_user', fields: ['user'])]
#[ORM\Index(name: 'idx_user_video_preference_video', fields: ['video'])]
class UserVideoPreference
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(inversedBy: 'videoPreferences')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?User $user = null;

    #[ORM\ManyToOne(inversedBy: 'userPreferences')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Video $video = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?VideoTrack $audioTrack = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?VideoTrack $subtitleTrack = null;

    #[ORM\Column]
    private bool $subtitlesEnabled = true;

    #[ORM\Column]
    private ?\DateTimeImmutable $updatedAt = null;

    public function getId(): ?int
    {
        return $this->id;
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

    public function getAudioTrack(): ?VideoTrack
    {
        return $this->audioTrack;
    }

    public function setAudioTrack(?VideoTrack $audioTrack): static
    {
        $this->audioTrack = $audioTrack;

        return $this;
    }

    public function getSubtitleTrack(): ?VideoTrack
    {
        return $this->subtitleTrack;
    }

    public function setSubtitleTrack(?VideoTrack $subtitleTrack): static
    {
        $this->subtitleTrack = $subtitleTrack;

        return $this;
    }

    public function isSubtitlesEnabled(): bool
    {
        return $this->subtitlesEnabled;
    }

    public function setSubtitlesEnabled(bool $subtitlesEnabled): static
    {
        $this->subtitlesEnabled = $subtitlesEnabled;

        return $this;
    }

    public function getUpdatedAt(): ?\DateTimeImmutable
    {
        return $this->updatedAt;
    }

    #[ORM\PrePersist]
    #[ORM\PreUpdate]
    public function setUpdatedAtValue(): void
    {
        $this->updatedAt = new \DateTimeImmutable();
    }
}
