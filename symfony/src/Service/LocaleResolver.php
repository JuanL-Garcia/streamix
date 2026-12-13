<?php

/** Resuelve el idioma de las consultas y proporciona el idioma de respaldo configurado. */

namespace App\Service;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

class LocaleResolver
{
    public function __construct(private string $defaultLocale = 'es')
    {
        $this->defaultLocale = TranslationLocale::normalize($defaultLocale);
    }
    public function fromRequest(Request $request): string
    {
        return $this->normalize(
            (string) $request->query->get('locale', $request->getLocale() ?: $this->defaultLocale),
        );
    }
    public function getDefaultLocale(): string
    {
        return $this->defaultLocale;
    }
    public function normalize(string $locale): string
    {
        try {
            return TranslationLocale::normalize($locale);
        } catch (\InvalidArgumentException $e) {
            throw new BadRequestHttpException($e->getMessage(), $e);
        }
    }
}
