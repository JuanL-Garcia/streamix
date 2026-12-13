<?php

/** Construye la respuesta localizada de una etiqueta y su apariencia para la interfaz. */

namespace App\Service;

use App\Entity\Tag;

class TagResponseTransformer
{
    public function __construct(private LocaleResolver $localeResolver) {}

    public function transform(Tag $tag, string $locale): array
    {
        $defaultLocale = $this->localeResolver->getDefaultLocale();

        return [
            'id' => $tag->getId(),
            'code' => $tag->getCode(),
            'name' => $tag->getLocalizedName($locale, $defaultLocale),
            'slug' => $tag->getLocalizedSlug($locale, $defaultLocale),
            'locale' => $locale,
            'resolvedLocale' => $tag->getTranslation($locale, $defaultLocale)?->getLocale(),
            'availableLocales' => $tag->getAvailableLocales(),
            'createdAt' => $tag->getCreatedAt()?->format('Y-m-d H:i:s'),
            'updatedAt' => $tag->getUpdatedAt()?->format('Y-m-d H:i:s'),
        ];
    }
}
