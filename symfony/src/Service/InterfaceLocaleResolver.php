<?php

declare(strict_types = 1);

namespace App\Service;

final class InterfaceLocaleResolver
{
    public function __construct(
        private readonly array $supportedLocales,
        private readonly string $defaultLocale,
    ) {
        if (!in_array($defaultLocale, $supportedLocales, true)) {
            throw new \LogicException(
                'The default interface locale must be supported.',
            );
        }
    }

    public function resolve(string $value): ?string
    {
        try {
            $candidate = TranslationLocale::normalize($value);
        } catch (\InvalidArgumentException) {
            return null;
        }

        // Busca primero la variante exacta y luego su idioma base.
        while ($candidate !== '') {
            if (in_array($candidate, $this->supportedLocales, true)) {
                return $candidate;
            }

            $separator = strrpos($candidate, '-');

            if ($separator === false) {
                break;
            }

            $candidate = substr($candidate, 0, $separator);
        }

        return null;
    }

    public function getDefaultLocale(): string
    {
        return $this->defaultLocale;
    }
}