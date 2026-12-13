<?php

/** Compone los metadatos localizados de una temporada para las respuestas de la API. */

namespace App\Service;
use App\Entity\Season;
class SeasonResponseTransformer
{
    public function __construct(private LocaleResolver $resolver) {}
    public function transform(Season $season, string $locale): array
    {
        $translation = $season->getTranslation($locale, $this->resolver->getDefaultLocale());
        return [
            'id' => $season->getId(),
            'seriesId' => $season->getSeries()?->getId(),
            'seasonNumber' => $season->getSeasonNumber(),
            'name' => $translation?->getName(),
            'description' => $translation?->getDescription(),
            'slug' => $translation?->getSlug(),
            'locale' => $locale,
            'resolvedLocale' => $translation?->getLocale(),
            'availableLocales' => $season->getAvailableLocales(),
            'poster' => $season->getPoster(),
            'isPublished' => $season->isPublished(),
            'createdAt' => $season->getCreatedAt()?->format(DATE_ATOM),
            'updatedAt' => $season->getUpdatedAt()?->format(DATE_ATOM),
        ];
    }
}
