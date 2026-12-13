<?php
namespace App\Controller\Seasons;
use App\Attribute\RequestDTO;
use App\DTO\Seasons\{CreateSeasonsDTO, UpdateSeasonsDTO};
use App\Entity\Season;
use App\Repository\{SeasonRepository, SeriesRepository};
use App\Service\{
    ApiResponseService,
    SeriesTagAggregatorService, 
    SeasonTranslationService, 
    LocaleResolver, 
    PaginationService, 
    SeasonResponseTransformer,
    VideoSourceRetirement
};
//use App\Service\SeriesTagAggregatorService;
//use App\Service\SeasonTranslationService;
use Doctrine\ORM\EntityManager;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\{JsonResponse, Request};

/**
 * Controlador encargado de listar, consultar, crear, actualizar y eliminar temporadas.
 * Recibe solicitudes GET, POST, PATCH y DELETE; resuelve traducciones y visibilidad,
 * y conserva la integridad del contenido y de las etiquetas agregadas al mover o eliminar temporadas.
 */
class SeasonsController extends AbstractController
{
    /**
     * Recibe los servicios de persistencia, traducción y transformación utilizados por los endpoints.
     * @param EntityManagerInterface $entityManager
     * @param SeasonRepository $seasons
     * @param SeriesRepository $series
     * @param SeasonTranslationService $translations
     * @param LocaleResolver $locales
     * @param SeasonResponseTransformer $transformer
     * @param ApiResponseService $response
     */
    public function __construct(
        private EntityManagerInterface $entityManager, private SeasonRepository $seasons, private SeriesRepository $series,
        private SeasonTranslationService $translations, private LocaleResolver $locales,
        private readonly \App\Service\ContentVisibility $visibility, private SeasonResponseTransformer $transformer, private ApiResponseService $response
    ) {}

    /**
     * Lista temporadas paginadas, ordenadas por número e identificador, con filtro opcional por seriesId.
     * Los usuarios normales solo ven temporadas publicadas dentro de series publicadas.
     * Acepta page y limit (predeterminados 1 y 10), seriesId positivo y locale; devuelve 200 o 400 si el filtro es inválido.
     * @param Request $request
     * @param PaginationService $pagination
     * @return JsonResponse
     */
    public function list(Request $request, PaginationService $pagination): JsonResponse
    {

        $queryBuilder = $this->seasons->createQueryBuilder('s')
                            ->join('s.series', 'parent')
                            ->orderBy('s.seasonNumber', 'ASC')
                            ->addOrderBy('s.id', 'ASC');

        if (!$this->isGranted('ROLE_ADMIN')){
            $queryBuilder->andWhere('s.isPublished = true AND parent.isPublished = true');
            if (!$this->visibility->allowsAdult()) $queryBuilder->andWhere('parent.ageRating <> 18');
        }

        if ($request->query->has('seriesId')){
            $seriesId = $request->query->getInt('seriesId');

            if($seriesId < 1){
                return $this->response->badRequest();
            }

            $queryBuilder->andWhere('parent.id = :parent')
               ->setParameter('parent', $seriesId);
        }

        $result = $pagination->paginate(
            $queryBuilder,
            $request->query->getInt('page', 1),
            $request->query->getInt('limit', 10)
        );

        $locale = $this->locales->fromRequest($request);

        return $this->response->ok(
            array_map(fn(Season $s) =>
                $this->transformer
                     ->transform($s, $locale),
                $result['data']
            ),
            'success.ok',
            $result['pagination']
        );
    }

    /**
     * Consulta una temporada y devuelve su representación localizada.
     * Responde 404 si no existe o si el usuario no puede ver la temporada o su serie.
     * @param int $id
     * @param Request $request
     * @return JsonResponse
     */
    public function show(int $id, Request $request): JsonResponse
    {
        $season = $this->seasons->find($id);

        if (!$season || (
                !$this->isGranted('ROLE_ADMIN') && (
                    !$season->isPublished() ||
                    !$season->getSeries()->isPublished() || !$this->visibility->allowsRating($season->getSeries()->getAgeRating())
                )
            )
        ){
            return $this->response->notFound();
        }

        return $this->response->ok(
            $this->transformer->transform(
                $season,
                $this->locales->fromRequest($request)
            )
        );
    }


    /**
     * Crea una temporada y sus traducciones dentro de la serie indicada, generando slugs cuando se omiten.
     * Devuelve 200 con la temporada; una serie inexistente produce 404. El resolver valida entradas (400)
     * y el subscriber convierte las restricciones únicas de la BD en conflictos 409.
     * @param CreateSeasonsDTO $dto
     * @param Request $request
     * @return JsonResponse
     */
    public function create(#[RequestDTO] CreateSeasonsDTO $dto, Request $request): JsonResponse
    {
        $parent = $this->series->find($dto->seriesId);

        if (!$parent){
            return $this->response->notFound('series.not_found');
        }

        $season = (new Season())->setSeries($parent)
                                ->setSeasonNumber($dto->seasonNumber)
                                ->setPoster($dto->poster)
                                ->setIsPublished($dto->isPublished);

        $this->translations->applyRequest(
            $season,
            $request->toArray(),
            $this->locales->fromRequest($request)
        );

        $this->entityManager->persist($season);

        $this->entityManager->flush();

        return $this->response->ok(
            $this->transformer->transform(
                $season,
                $this->locales->fromRequest($request)
            )
        );
    }

    /**
     * Actualiza parcialmente una temporada, conservando campos omitidos y slugs existentes.
     * Poster null elimina la imagen. Si cambia de serie, reconstruye ambos agregados en una transacción.
     * Devuelve 200; ante conflictos 409 o fallos de persistencia se revierten los cambios.
     * @param int $id
     * @param UpdateSeasonsDTO $dto
     * @param Request $request
     * @param SeriesTagAggregatorService $aggregator
     * @return JsonResponse
     */
    public function update(int $id, #[RequestDTO] UpdateSeasonsDTO $dto, Request $request, SeriesTagAggregatorService $aggregator): JsonResponse
    {
        $season = $this->seasons->find($id);

        if(!$season){
            return $this->response->notFound();
        }

        $payload = $request->toArray();
        $locale = $this->locales->fromRequest($request);

        $previousSeries = $season->getSeries();
        $targetSeries = $previousSeries;

        if($dto->seriesId !== null){

            $targetSeries = $this->series->find($dto->seriesId);

            if(!$targetSeries){
                return $this->response->notFound('series.not_found');
            }
        }

        $seriesChanged = $previousSeries->getId() !== $targetSeries->getId();
        $season->setSeries($targetSeries);

        if ($dto->seasonNumber !== null){
            $season->setSeasonNumber($dto->seasonNumber);
        }

        if ($dto->isPublished !== null){
            $season->setIsPublished($dto->isPublished);
        }

        if (array_key_exists('poster', $request->toArray())){
            $season->setPoster($dto->poster);
        }

        $this->translations->applyRequest(
            $season,
            $request->toArray(),
            $this->locales->fromRequest($request)
        );

        $this->entityManager->wrapInTransaction(
            function(EntityManagerInterface $entityManager) use (
                $season,
                $seriesChanged,
                $previousSeries,
                $targetSeries,
                $aggregator
            ): void{
                $season->setUpdatedAt(new \DateTimeImmutable());

                $entityManager->flush();

                if($seriesChanged){
                    $aggregator->rebuildForSeries($previousSeries);
                    $aggregator->rebuildForSeries($targetSeries);
                }
            }
        );

        return $this->response->ok(
            $this->transformer->transform(
                $season,
                $this->locales->fromRequest($request)
            )
        );
    }

    /**
     * Elimina una temporada y su contenido dependiente mediante Doctrine y reconstruye el agregado de la serie.
     * Ambas operaciones comparten una transacción para revertir el borrado si falla la reconstrucción.
     * Devuelve 200, o 404 si la temporada no existe; no elimina archivos físicos.
     * @param int $id
     * @param SeriesTagAggregatorService $aggregator
     * @param VideoSourceRetirement $retirement
     * @return JsonResponse
     */
    public function delete(int $id, SeriesTagAggregatorService $aggregator, VideoSourceRetirement $retirement): JsonResponse {
        $season = $this->seasons->find($id);

        if($season === null){
            return $this->response->notFound();
        }

        $deleted = $this->entityManager->wrapInTransaction(
            function (EntityManagerInterface $entityManager) use (
                $season,
                $id,
                $aggregator,
                $retirement,
            ): bool {
                $db = $entityManager->getConnection();

                //Bloquear la temporada antes de enumerar sus videos.
                $exists = $db->fetchOne(
                    'SELECT id
                     FROM season
                     WHERE id = ?
                     FOR UPDATE',
                     [$id]
                );

                if($exists === false){
                    return false;
                }

                //Obtener la relación actual por si cambió desde la lectura inicial.
                $entityManager->refresh($season);
                $series = $season->getSeries();

                $videosIds = $db->fetchFirstColumn(
                    'SELECT id
                     FROM video
                     WHERE season_id = ?
                     ORDER BY id
                     FOR UPDATE',
                     [$id]
                );

                foreach($videosIds as $videoId){
                    $retirement->retireForVideo((int)$videoId);
                }

                $entityManager->remove($season);
                $entityManager->flush();

                // La serie sigue existiendo: reconstruir su agregado
                $aggregator->rebuildForSeries($series);

                return true;
            }
        );

        if(!$deleted){
            return $this->response->notFound();
        }
        /*
        $series = $season->getSeries();

        $this->entityManager->wrapInTransaction(
            function(EntityManagerInterface $entityManager) use (
                $season,
                $series,
                $aggregator
            ): void{
                $entityManager->remove($season);
                $entityManager->flush();

                $aggregator->rebuildForSeries($series);
            }
        );
        */

        return $this->response->ok();
    }
    /**
     * Devuelve nombres localizados de temporada y serie, conteo de videos y confirmación traducida.
     * Requiere ROLE_ADMIN (incluye ROLE_SUPER_USER), no modifica contenido y deshabilita la caché.
     * Devuelve 200; errores 403 sin permisos, 404 si no existe y 400 si el locale es inválido.
     * @param int $id
     * @param Request $request
     * @param \Symfony\Contracts\Translation\TranslatorInterface $translator
     * @return JsonResponse
     */
    public function deletionPreview(
        int $id,
        Request $request,
        \Symfony\Contracts\Translation\TranslatorInterface $translator
    ): JsonResponse {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $season = $this->seasons->find($id);
        if (!$season) {
            return $this->response->notFound();
        }

        $locale = $this->locales->fromRequest($request);
        $defaultLocale = $this->locales->getDefaultLocale();
        $series = $season->getSeries();
        $seasonTranslation = $season->getTranslation($locale, $defaultLocale);
        $seriesTranslation = $series->getTranslation($locale, $defaultLocale);
        $name = $seasonTranslation?->getName()
            ?? $translator->trans('untitled_season', [], 'season_deletion', $locale);
        $seriesTitle = $seriesTranslation?->getTitle()
            ?? $translator->trans('untitled_series', [], 'season_deletion', $locale);

        $videoCount = (int) $this->entityManager->createQueryBuilder()
            ->select('COUNT(video.id)')
            ->from(\App\Entity\Video::class, 'video')
            ->where('video.season = :season')
            ->setParameter('season', $season)
            ->getQuery()
            ->getSingleScalarResult();

        $response = $this->response->ok([
            'id' => $season->getId(),
            'seriesId' => $series->getId(),
            'name' => $name,
            'seriesTitle' => $seriesTitle,
            'locale' => $locale,
            'resolvedLocale' => $seasonTranslation?->getLocale(),
            'seriesResolvedLocale' => $seriesTranslation?->getLocale(),
            'videoCount' => $videoCount,
            'confirmationMessage' => $translator->trans(
                'confirmation',
                ['name' => $name, 'seriesTitle' => $seriesTitle, 'videoCount' => $videoCount],
                'season_deletion',
                $locale
            ),
        ]);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
