<?php

namespace App\Service;

use App\Entity\{Series, Season, Video, Tag};
use App\Exception\ApiException;
use App\Repository\SeasonTranslationRepository;
use Symfony\Component\String\Slugger\AsciiSlugger;

/**
 * Servicio de traducción de temporadas que genera slugs con el título de la serie y el nombre de temporada.
 * Respeta el idioma y su fallback, limita la longitud y añade un sufijo cuando existe una colisión.
 * La clase base conserva los slugs existentes al renombrar o mover temporadas.
 */
final class SeasonTranslationService extends ContentTranslationService
{
    private const MAX_SLUG_LENGTH = 255;

    /**
     * Recibe el repositorio para consultar slugs ocupados y el resolvedor del idioma predeterminado.
     * @param SeasonTranslationRepository $repository
     * @param LocaleResolver $localeResolver
     */
    public function __construct(
        private SeasonTranslationRepository $repository,
        private LocaleResolver $localeResolver
    ) {
    }

    /**
     * Genera un slug localizado de hasta 255 caracteres y busca un candidato libre en ese idioma.
     * Añade un sufijo aleatorio solo si existe una colisión; la BD protege también solicitudes simultáneas.
     * Lanza ApiException 409 si agota los intentos y LogicException si la temporada no tiene serie.
     * @param Series|Season|Video|Tag $entity
     * @param string $text
     * @param string $locale
     * @return string
     */
    protected function generateSlug(
        Series|Season|Video|Tag $entity,
        string $text,
        string $locale
    ): string {
        if (!$entity instanceof Season) {
            return parent::generateSlug($entity, $text, $locale);
        }

        $series = $entity->getSeries();

        if ($series === null) {
            throw new \LogicException(
                'La temporada debe tener una serie antes de generar su slug.'
            );
        }

        $seriesTitle = $series->getTranslation(
            $locale,
            $this->localeResolver->getDefaultLocale()
        )?->getTitle();

        // Respaldo técnico si la serie todavía no tiene traducciones.
        $seriesTitle ??= 'series-' . $series->getId();

        $base = strtolower(
            (string) (new AsciiSlugger())->slug(
                $seriesTitle . ' ' . trim($text),
                '-'
            )
        );

        if ($base === '') {
            $base = 'season-' . substr(
                hash('sha256', $seriesTitle . '|' . $text),
                0,
                12
            );
        }

        $candidate = $this->truncateSlug(
            $base,
            self::MAX_SLUG_LENGTH
        );

        if (!$this->exists($candidate, $locale)) {
            return $candidate;
        }

        // Solo añade sufijo cuando el slug ya está ocupado.
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $suffix = '-' . bin2hex(random_bytes(4));

            $candidate = $this->truncateSlug(
                $base,
                self::MAX_SLUG_LENGTH - strlen($suffix)
            ) . $suffix;

            if (!$this->exists($candidate, $locale)) {
                return $candidate;
            }
        }

        throw new ApiException(409, 'season_conflict.slug');
    }

    /**
     * Consulta si un slug ya está ocupado por una traducción en el idioma indicado.
     * Esta consulta no sustituye la restricción única de la BD.
     * @param string $slug
     * @param string $locale
     * @return bool
     */
    private function exists(string $slug, string $locale): bool
    {
        return $this->repository->findOneBy([
            'locale' => $locale,
            'slug' => $slug,
        ]) !== null;
    }

    /**
     * Recorta el slug ASCII al límite indicado, procurando terminar en una palabra completa.
     * @param string $slug
     * @param int $maxLength
     * @return string
     */
    private function truncateSlug(string $slug, int $maxLength): string
    {
        if (strlen($slug) <= $maxLength) {
            return $slug;
        }

        $truncated = substr($slug, 0, $maxLength);
        $lastSeparator = strrpos($truncated, '-');

        // Intenta terminar en una palabra completa.
        if ($lastSeparator !== false && $lastSeparator > 0) {
            $truncated = substr($truncated, 0, $lastSeparator);
        }

        return rtrim($truncated, '-');
    }
}
