<?php

/** Aplica traducciones de series mediante las reglas compartidas de contenido localizado. */

namespace App\Service;
use App\Entity\Series;
class SeriesTranslationService extends ContentTranslationService
{
    public function applyPayload(Series $series, array $payload): void
    {
        $this->upsert($series, $payload);
    }
}
