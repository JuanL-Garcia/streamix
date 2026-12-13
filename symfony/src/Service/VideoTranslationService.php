<?php

namespace App\Service;

use App\Entity\{Series, Season, Video, Tag};
use App\Exception\ApiException;
use App\Repository\VideoTranslationRepository;
use Symfony\Component\String\Slugger\AsciiSlugger;

/**
 * Genera slugs de videos con serie, temporada, episodio e idioma.
 * la clase base conserva los slugs existentes y valida las traducciones.
 */
final class VideoTranslationService extends ContentTranslationService
{

    private const MAX_SLUG_LENGTH = 255;

    public function __construct(
        private VideoTranslationRepository $repository,
        private LocaleResolver $localeResolver
    ){}

    /**
     * Genera un slug nuevo; añade el UUID del video ante una colisión.
     * La restricción única de BD sigue protegiendo escrituras simultaneas.
     */
    protected function generateSlug(
        Series|Season|Video|Tag $entity,
        string $text,
        string $locale
    ): string {
        
        if(!$entity instanceof Video){
            return parent::generateSlug($entity, $text, $locale);
        }

        $season        = $entity->getSeason();
        $series        = $season?->getSeries();
        $seasonNumber  = $season?->getSeasonNumber();
        $episodeNumber = $entity->getEpisodeNumber();

        if($series === null || $seasonNumber === null || $seasonNumber < 1 ||
           $episodeNumber === null || $episodeNumber < 1){
        
           throw new \LogicException('El video necesita serie, temporada y número de episodio válidos.');
        
        }

        $locale = TranslationLocale::normalize($locale);

        $seriesTitle = $series->getTranslation($locale, $this->localeResolver->getDefaultLocale())?->getTitle();

        $seriesPart = (string) (new AsciiSlugger())->slug(
            $seriesTitle ?? '', 
            '-'
        );

        if($seriesPart === ''){
            $seriesPart = 'Series-'.$series->getId();
        }

        $suffix = sprintf(
            '-%d-%d-%s',
            $seasonNumber,
            $episodeNumber,
            $locale
        );

        $candidate = $this->composeSlug($seriesPart, $suffix);

        if(!$this->exists($candidate, $locale)){
            return $candidate;
        }

        $candidate = $this->composeSlug($seriesPart, $suffix.'-'.$entity->getPublicId());

        if(!$this->exists($candidate, $locale)){
            return $candidate;
        }

        throw new ApiException(409, 'video_conflict.slug');
    }

    /**
     * Recorta únicamente el nombre de la serie.
     * Conserva completos los números, idioma y UUID cuando corresponde
     */
    private function composeSlug(string $seriesPart, string $suffix): string {
        $availableLength = self::MAX_SLUG_LENGTH - strlen($suffix);

        if($availableLength < 1){
            throw new \LogicException('El sufijo excede el límite del slug');
        }

        $prefix = rtrim(substr($seriesPart, 0, $availableLength), '-');

        if($prefix === ''){
            $prefix = 's';
        }

        return $prefix.$suffix;
    }

    /**
     * Comprueba si el candidato está ocupado en el idioma indicado.
     */
    private function exists(string $slug, string $locale): bool {
        return $this->repository->findOneBy([
            'locale' => $locale,
            'slug'   => $slug,
        ]) !== null;
    }
}