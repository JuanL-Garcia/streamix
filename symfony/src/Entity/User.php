<?php

namespace App\Entity;

use App\Repository\UserRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;

#[ORM\Entity(repositoryClass: UserRepository::class)]
#[ORM\UniqueConstraint(name: 'UNIQ_IDENTIFIER_EMAIL', fields: ['email'])]
#[UniqueEntity(fields: ['email'], message: 'There is already an account with this email')]

class User implements UserInterface, PasswordAuthenticatedUserInterface
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 180)]
    private ?string $email = null;

    /**
     * @var list<string> The user roles
     */
    #[ORM\Column]
    private array $roles = [];

    /**
     * @var string The hashed password
     */
    #[ORM\Column]
    private ?string $password = null;

    #[ORM\Column(length: 100)]
    private ?string $username = null;



    #[ORM\Column(length: 50, nullable: true)]
    private ?string $theme = null;

    #[ORM\Column(length: 35)]
    private ?string $interfaceLocale = 'es';

    #[ORM\Column]
    private ?\DateTimeImmutable $createdAt = null;

    #[ORM\Column]
    private ?\DateTimeImmutable $updatedAt = null;

    /**
     * @var Collection<int, Progress>
     */
    #[ORM\OneToMany(targetEntity: Progress::class, mappedBy: 'user', orphanRemoval: true)]
    private Collection $progress;

    /**
     * @var Collection<int, UserSession>
     */
    #[ORM\OneToMany(targetEntity: UserSession::class, mappedBy: 'user')]
    private Collection $userSessions;

    #[ORM\Column]
    private ?bool $isVerified = null;

    #[ORM\Column(length: 35, nullable: true)]
    private ?string $preferredAudioLocale = null;

    #[ORM\Column(length: 35, nullable: true)]
    private ?string $preferredSubtitleLocale = null;

    #[ORM\Column]
    private bool $subtitlesEnabled = false;

    /**
     * @var Collection<int, UserVideoPreference>
     */
    #[ORM\OneToMany(targetEntity: UserVideoPreference::class, mappedBy: 'user', orphanRemoval: true)]
    private Collection $videoPreferences;

    #[ORM\Column(options: ['default' => false])]
    private bool $adultContentEnabled = false;

    public function isAdultContentEnabled(): bool { return $this->adultContentEnabled; }
    public function setAdultContentEnabled(bool $enabled): static
    {
        $this->adultContentEnabled = $enabled;
        return $this;
    }

    public function __construct()
    {
        $this->progress = new ArrayCollection();
        $this->userSessions = new ArrayCollection();
        $this->videoPreferences = new ArrayCollection();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getEmail(): ?string
    {
        return $this->email;
    }

    public function setEmail(string $email): static
    {
        $this->email = $email;

        return $this;
    }

    /**
     * A visual identifier that represents this user.
     *
     * @see UserInterface
     */
    public function getUserIdentifier(): string
    {
        return (string) $this->email;
    }

    /**
     * @see UserInterface
     */
    public function getRoles(): array
    {
        $roles = $this->roles;
        // guarantee every user at least has ROLE_USER
        $roles[] = 'ROLE_USER';

        return array_unique($roles);
    }

    /**
     * @param list<string> $roles
     */
    public function setRoles(array $roles): static
    {
        $this->roles = $roles;

        return $this;
    }

    /**
     * @see PasswordAuthenticatedUserInterface
     */
    public function getPassword(): ?string
    {
        return $this->password;
    }

    public function setPassword(string $password): static
    {
        $this->password = $password;

        return $this;
    }

    /**
     * Ensure the session doesn't contain actual password hashes by CRC32C-hashing them, as supported since Symfony 7.3.
     */
    public function __serialize(): array
    {
        $data = (array) $this;
        $data["\0".self::class."\0password"] = hash('crc32c', $this->password);

        return $data;
    }

    #[\Deprecated]
    public function eraseCredentials(): void
    {
        // @deprecated, to be removed when upgrading to Symfony 8
    }

    public function getUsername(): ?string
    {
        return $this->username;
    }

    public function setUsername(string $username): static
    {
        $this->username = $username;

        return $this;
    }

    public function getTheme(): ?string
    {
        return $this->theme;
    }

    public function setTheme(?string $theme): static
    {
        $this->theme = $theme;

        return $this;
    }

    public function getInterfaceLocale(): ?string
    {
        return $this->interfaceLocale;
    }

    public function setInterfaceLocale(string $interfaceLocale): static
    {
        $this->interfaceLocale = \App\Service\TranslationLocale::normalize($interfaceLocale);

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
            $progress->setUser($this);
        }

        return $this;
    }

    public function removeProgress(Progress $progress): static
    {
        if ($this->progress->removeElement($progress)) {
            // set the owning side to null (unless already changed)
            if ($progress->getUser() === $this) {
                $progress->setUser(null);
            }
        }

        return $this;
    }

    /**
     * @return Collection<int, UserSession>
     */
    public function getUserSessions(): Collection
    {
        return $this->userSessions;
    }

    public function addUserSession(UserSession $userSession): static
    {
        if (!$this->userSessions->contains($userSession)) {
            $this->userSessions->add($userSession);
            $userSession->setUser($this);
        }

        return $this;
    }

    public function removeUserSession(UserSession $userSession): static
    {
        if ($this->userSessions->removeElement($userSession)) {
            // set the owning side to null (unless already changed)
            if ($userSession->getUser() === $this) {
                $userSession->setUser(null);
            }
        }

        return $this;
    }

    public function isVerified(): ?bool
    {
        return $this->isVerified;
    }

    public function setIsVerified(bool $isVerified): static
    {
        $this->isVerified = $isVerified;

        return $this;
    }

    public function getPreferredAudioLocale(): ?string
    {
        return $this->preferredAudioLocale;
    }

    public function setPreferredAudioLocale(?string $preferredAudioLocale): static
    {
        $this->preferredAudioLocale = $this->normalizeNullableLocale($preferredAudioLocale);

        return $this;
    }

    public function getPreferredSubtitleLocale(): ?string
    {
        return $this->preferredSubtitleLocale;
    }

    public function setPreferredSubtitleLocale(?string $preferredSubtitleLocale): static
    {
        $this->preferredSubtitleLocale = $this->normalizeNullableLocale($preferredSubtitleLocale);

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

    /**
     * @return Collection<int, UserVideoPreference>
     */
    public function getVideoPreferences(): Collection
    {
        return $this->videoPreferences;
    }

    private function normalizeNullableLocale(?string $locale): ?string
    {
        if ($locale === null || trim($locale) === '') {
            return null;
        }

        return \App\Service\TranslationLocale::normalize($locale);
    }
}
