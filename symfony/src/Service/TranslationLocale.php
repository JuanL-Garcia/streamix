<?php

/** Normaliza códigos de idioma y construye los candidatos de traducción con su respaldo. */

namespace App\Service;
final class TranslationLocale
{
    public static function normalize(string $locale): string
    {
        $locale = strtolower(str_replace('_', '-', trim($locale)));
        if (strlen($locale) > 35 || !preg_match('/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/D', $locale)) {
            throw new \InvalidArgumentException('Invalid locale.');
        }
        return $locale;
    }
    public static function candidates(string $locale, string $defaultLocale): array
    {
        $result = [];
        foreach ([$locale, $defaultLocale] as $value) {
            $value = self::normalize($value);
            do {
                $result[] = $value;
                $position = strrpos($value, '-');
                $value = $position === false ? '' : substr($value, 0, $position);
            } while ($value !== '');
        }
        return array_values(array_unique($result));
    }
    public static function select(
        iterable $translations,
        string $locale,
        string $defaultLocale,
    ): mixed {
        $byLocale = [];
        foreach ($translations as $translation) {
            $byLocale[$translation->getLocale()] = $translation;
        }
        foreach (self::candidates($locale, $defaultLocale) as $candidate) {
            if (isset($byLocale[$candidate])) {
                return $byLocale[$candidate];
            }
        }
        ksort($byLocale);
        return $byLocale === [] ? null : reset($byLocale);
    }
}
