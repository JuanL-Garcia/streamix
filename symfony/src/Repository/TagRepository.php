<?php

namespace App\Repository;

use App\Entity\Tag;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Tag>
 */
class TagRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry, private \App\Service\LocaleResolver $locales)
    {
        parent::__construct($registry, Tag::class);
    }

    /**
     * @return Tag[]
     */
    public function findByCanonicalOrLocalizedSlugs(array $slugs, string $locale): array
    {
        if ($slugs === []) {
            return [];
        }

        return $this->createQueryBuilder('t')
            ->select('DISTINCT t')
            ->leftJoin('t.translations', 'tt', 'WITH', 'tt.locale IN (:locales)')
            ->andWhere('t.code IN (:slugs) OR tt.slug IN (:slugs)')
            ->setParameter('slugs', $slugs)
            ->setParameter('locales', \App\Service\TranslationLocale::candidates($locale, $this->locales->getDefaultLocale()))
            ->getQuery()
            ->getResult();
    }

    //    /**
    //     * @return Tag[] Returns an array of Tag objects
    //     */
    //    public function findByExampleField($value): array
    //    {
    //        return $this->createQueryBuilder('t')
    //            ->andWhere('t.exampleField = :val')
    //            ->setParameter('val', $value)
    //            ->orderBy('t.id', 'ASC')
    //            ->setMaxResults(10)
    //            ->getQuery()
    //            ->getResult()
    //        ;
    //    }

    //    public function findOneBySomeField($value): ?Tag
    //    {
    //        return $this->createQueryBuilder('t')
    //            ->andWhere('t.exampleField = :val')
    //            ->setParameter('val', $value)
    //            ->getQuery()
    //            ->getOneOrNullResult()
    //        ;
    //    }
}
