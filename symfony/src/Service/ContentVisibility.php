<?php
namespace App\Service;

use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;

/** Shared restriction for catalog metadata, progress and media delivery. */
final class ContentVisibility
{
    public function __construct(private readonly Security $security) {}
    public function allowsAdult(): bool
    {
        $user = $this->security->getUser();
        return $user instanceof User && $user->isAdultContentEnabled();
    }
    public function allowsRating(?int $rating): bool
    {
        return $rating !== \App\Entity\Series::AGE_NC17 || $this->allowsAdult();
    }
}
