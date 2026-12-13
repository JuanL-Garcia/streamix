<?php

/** Compone los metadatos localizados de la serie y sus etiquetas para la API. */

namespace App\Service;

use App\Entity\Series;

class SeriesResponseTransformer
{
    public function __construct(private LocaleResolver $localeResolver) {}

    public function transform(Series $series, string $locale): array
    {
        $defaultLocale = $this->localeResolver->getDefaultLocale();

        return [
            'id' => $series->getId(),
            'title' => $series->getLocalizedTitle($locale, $defaultLocale),
            'description' => $series->getLocalizedDescription($locale, $defaultLocale),
            'slug' => $series->getLocalizedSlug($locale, $defaultLocale),
            'locale' => $locale,
            'resolvedLocale' => $series->getTranslation($locale, $defaultLocale)?->getLocale(),
            'availableLocales' => $series->getAvailableLocales(),
            'ageRating' => $series->getAgeRating(),
            'ageLabel' => $series->getAgeRatingLabel(),
            'poster' => $series->getPoster(),
            'tags' => array_values(
                array_filter(
                    array_map(
                        fn($tag) => $tag->getLocalizedSlug($locale, $defaultLocale),
                        $series->getTags()->toArray(),
                    ),
                ),
            ),
            'isPublished' => $series->isPublished(),
            'createdAt' => $series->getCreatedAt()?->format('Y-m-d H:i:s'),
            'updatedAt' => $series->getUpdatedAt()?->format('Y-m-d H:i:s'),
        ];
    }
}
