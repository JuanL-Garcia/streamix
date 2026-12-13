<?php
namespace App\Service;
use App\Entity\{Series, Season, Video, Tag, SeriesTranslation, SeasonTranslation, VideoTranslation, TagTranslation};
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\String\Slugger\AsciiSlugger;

/**
 * Servicio compartido para crear o actualizar traducciones de series, temporadas, videos y etiquetas.
 * Valida textos, locales y slugs y permite especializar la generación sin alterar los slugs existentes.
 */
class ContentTranslationService
{

    /**
     * Aplica los textos directos al idioma solicitado y después procesa la lista translations.
     * Rechaza listas inválidas y locales repetidos; no realiza flush ni inicia transacciones.
     * @param Series|Season|Video|Tag $entity
     * @param array $payload
     * @param string $locale
     * @return void
     */
    public function applyRequest(Series|Season|Video|Tag $entity, array $payload, string $locale): void
    {
        $field = $entity instanceof Season || $entity instanceof Tag ? 'name' : 'title';
        $fields = $entity instanceof Tag ? [$field, 'slug'] : [$field, 'description', 'slug'];
        $direct = array_intersect_key($payload, array_flip($fields));
        if ($direct !== []) $this->upsert($entity, ['locale' => $locale] + $direct);
        if (array_key_exists('translations', $payload)) {
            if (!is_array($payload['translations']) || !array_is_list($payload['translations'])) throw new BadRequestHttpException('translations must be a list.');
            $seen = [];
            foreach ($payload['translations'] as $translation) {
                if (!is_array($translation)) throw new BadRequestHttpException('Invalid translation.');
                $key = $this->locale($translation['locale'] ?? null);
                if (isset($seen[$key])) throw new BadRequestHttpException('Duplicate translation locale.');
                $seen[$key] = true;
                $this->upsert($entity, $translation);
            }
        }
    }

    /**
     * Crea o actualiza una traducción de la entidad en el idioma indicado.
     * Prioriza el slug explícito, después el existente y finalmente uno generado; valida longitudes y texto obligatorio.
     * @param Series|Season|Video|Tag $entity
     * @param array $payload
     * @return void
     */
    public function upsert(Series|Season|Video|Tag $entity, array $payload): void
    {
        $locale = $this->locale($payload['locale'] ?? null);
        $field = $entity instanceof Season || $entity instanceof Tag ? 'name' : 'title';
        $getter = 'get'.ucfirst($field);
        $setter = 'set'.ucfirst($field);
        $translation = null;

        foreach($entity->getTranslations() as $candidate){
            if ($candidate->getLocale() === $locale) { $translation = $candidate; break; }
        }

        $text = array_key_exists($field, $payload) ? $payload[$field] : $translation?->$getter();
        $max = $entity instanceof Tag ? 100 : ($entity instanceof Season ? 120 : 255);

        if(!is_string($text) || trim($text) === '' || mb_strlen($text) > $max)
            throw new BadRequestHttpException('Invalid translated title/name.');

        $description = array_key_exists('description', $payload) ? $payload['description'] : ($translation && !($entity instanceof Tag) ? $translation->getDescription() : null);

        if($description !== null && (!is_string($description) || mb_strlen($description) > 2000))
            throw new BadRequestHttpException('Invalid description.');

        //$slug = $payload['slug'] ?? $translation?->getSlug() ?? $this->slugify($text);
        $slug = $payload['slug']
             ?? $translation?->getSlug()
             ?? $this->generateSlug($entity, $text, $locale);

        if(!is_string($slug) || trim($slug) === '' || mb_strlen($slug) > ($entity instanceof Tag ? 100 : 255))
            throw new BadRequestHttpException('Invalid slug.');

        if($translation === null) {
            $translation = match (true) {
                $entity instanceof Series => new SeriesTranslation(),
                $entity instanceof Season => new SeasonTranslation(),
                $entity instanceof Video => new VideoTranslation(),
                default => new TagTranslation(),
            };
            $translation->setLocale($locale);
            $entity->addTranslation($translation);
        }

        $translation->$setter(trim($text));
        $translation->setSlug($slug);

        if(!($entity instanceof Tag))
            $translation->setDescription($description);
    }

    /**
     * Convierte texto a un slug ASCII con guiones bajos para el comportamiento compartido.
     * Si la normalización resulta vacía, genera un identificador derivado del texto.
     * @param string $text
     * @return string
     */
    public function slugify(string $text): string
    {
        $slug = strtolower((string) (new AsciiSlugger())->slug($text, '_'));
        return $slug !== '' ? $slug : 'content_'.substr(hash('sha256', $text), 0, 16);
    }

    /**
     * Valida y normaliza el código de idioma; convierte errores de formato en BadRequestHttpException.
     * @param mixed $locale
     * @return string
     */
    private function locale(mixed $locale): string
    {
        if (!is_string($locale)) throw new BadRequestHttpException('A translation locale is required.');
        try { return TranslationLocale::normalize($locale); }
        catch (\InvalidArgumentException $e) { throw new BadRequestHttpException($e->getMessage(), $e); }
    }

    /**
     * Genera el slug predeterminado para una traducción nueva sin slug explícito.
     * Las especializaciones pueden personalizarlo sin cambiar la prioridad del slug existente.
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
        return $this->slugify($text);
    }
}
