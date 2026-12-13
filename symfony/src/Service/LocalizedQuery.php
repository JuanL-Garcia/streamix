<?php

/** Prepara consultas localizadas conservando los parámetros de idioma y respaldo. */

namespace App\Service;
use Doctrine\ORM\QueryBuilder;
final class LocalizedQuery
{
    public static function field(
        QueryBuilder $qb,
        string $root,
        string $class,
        string $parent,
        string $field,
        string $locale,
        string $defaultLocale,
    ): string {
        $values = [];
        foreach (TranslationLocale::candidates($locale, $defaultLocale) as $index => $candidate) {
            $alias = 'localized' . $index;
            $qb->leftJoin(
                $root . '.translations',
                $alias,
                'WITH',
                $alias . '.locale = :' . $alias,
            )->setParameter($alias, $candidate);
            $values[] = $alias . '.' . $field;
        }
        $qb->leftJoin(
            $root . '.translations',
            'localizedFirst',
            'WITH',
            'localizedFirst.locale = (SELECT MIN(fallbackTranslation.locale) FROM ' .
                $class .
                ' fallbackTranslation WHERE fallbackTranslation.' .
                $parent .
                ' = ' .
                $root .
                ')',
        );
        $values[] = 'localizedFirst.' . $field;
        return 'COALESCE(' . implode(', ', $values) . ')';
    }
}
