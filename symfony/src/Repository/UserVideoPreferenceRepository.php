<?php

namespace App\Repository;

use App\Entity\User;
use App\Entity\UserVideoPreference;
use App\Entity\Video;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<UserVideoPreference>
 */
class UserVideoPreferenceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, UserVideoPreference::class);
    }

    public function findForUserAndVideo(User $user, Video $video): ?UserVideoPreference
    {
        return $this->findOneBy([
            'user' => $user,
            'video' => $video,
        ]);
    }
}
