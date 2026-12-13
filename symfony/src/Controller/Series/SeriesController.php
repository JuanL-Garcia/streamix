<?php

namespace App\Controller\Series;

use App\DTO\Series\CreateSeriesDTO;
use App\DTO\Series\UpdateSeriesDTO;
use App\Attribute\RequestDTO;
use App\Entity\Series;
use App\Repository\SeriesRepository;
use App\Repository\TagRepository;
use App\Service\ApiResponseService;
use App\Service\LocaleResolver;
use App\Service\SeriesTagAggregatorService;
use App\Service\SeriesResponseTransformer;
use App\Service\SeriesTranslationService;
use App\Service\VideoSourceRetirement;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Contracts\Translation\TranslatorInterface;
use App\Exception\NotFoundException;

/**
 * Controlador encargado de manejar las rutas relacionadas con las series, como listar todas las series,
 * crear una nueva serie, mostrar la informacion de una serie, actualizar una serie y eliminar una serie.
 * Recibe solicitudes HTTP GET, POST, PUT y DELETE, valida los datos recibidos y devuelve respuestas JSON
 * con la informacion de las series o mensajes de exito o error.
 */
class SeriesController extends AbstractController
{

    public function __construct(private TranslatorInterface $translator, private readonly \App\Service\ContentVisibility $visibility)
    {
    }

    /**
     * Funcion que lista todas las series, recibe una solicitud HTTP GET con parametros de paginacion, busqueda, filtrado y ordenamiento,
     * consulta la base de datos para obtener las series que cumplen con los parametros especificados y devuelve un JSON con la informacion de las series y los datos de paginacion.
      * @param Request $request
     * @param SeriesRepository $seriesRepository
     * @param PaginationService $paginationService
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
      * Parámetros de consulta:
     * - page (int): número de página para paginación (default: 1)
     * - limit (int): número de items por página para paginación (default: 10)
     * - search (string): término de búsqueda para filtrar por título o descripción
     * - ageRating (int): filtro por clasificación por edad
     * - tags (array): lista de slugs de tags para filtrar por etiquetas (match=all o match=any)
     * - sort (string): campo para ordenar (title o updatedAt, default: updatedAt)
     * - order (string): orden de clasificación (ASC o DESC, default: DESC)
     * - match (string): modo de coincidencia para etiquetas (all o any, default: all)
     */
    public function list(
        Request $request,
        SeriesRepository $seriesRepository,
        \App\Service\PaginationService $paginationService,
        LocaleResolver $localeResolver,
        SeriesResponseTransformer $seriesTransformer,
        \App\Service\ApiResponseService $apiResponse
    ): JsonResponse {

        $page  = (int) $request->query->get('page', 1);
        $limit = (int) $request->query->get('limit', 10);

        $search    = $request->query->get('search');
        $ageRating = $request->query->get('ageRating');
        $tags      = $request->query->all('tags');
        $sort      = $request->query->get('sort', 'updatedAt');
        $order     = strtoupper($request->query->get('order', 'DESC'));

        $matchMode     = $request->query->get('match', 'all'); // all | any
        $locale        = $localeResolver->fromRequest($request);
        $defaultLocale = $localeResolver->getDefaultLocale();

        $queryBuilder = $seriesRepository->createQueryBuilder('s')
            ->select('DISTINCT s');

        if (!$this->isGranted('ROLE_ADMIN') && !$this->isGranted('ROLE_SUPER_USER')) {
            $queryBuilder->andWhere('s.isPublished = true');
            if (!$this->visibility->allowsAdult()) $queryBuilder->andWhere('s.ageRating <> 18');
        }

        $query = $request->query->all();

        if(array_key_exists('isPublished', $query)){
            $publication = $query['isPublished'];

            if(!in_array($publication, ['0', '1'], true)){
                return $apiResponse->badRequest();
            }

            $queryBuilder->andWhere('s.isPublished = :publication')
                         ->setParameter('publication', $publication === '1');
        }

        if ($search) {
            $queryBuilder->leftJoin('s.translations', 'stSearch');
            $queryBuilder->andWhere(
                '(LOWER(stSearch.title) LIKE LOWER(:search) OR LOWER(stSearch.description) LIKE LOWER(:search) OR LOWER(stSearch.slug) LIKE LOWER(:search))'
            )->setParameter('search', "%{$search}%");
        }

        if ($ageRating !== null && $ageRating !== '') {
            $queryBuilder->andWhere('s.ageRating = :ageRating')
                ->setParameter('ageRating', $ageRating);
        }
        
        if(!empty($tags)){
            $tags = array_values(array_unique($tags));

            $tagCountQuery = 'SELECT COUNT(DISTINCT filterTag.id)
                              FROM App\Entity\SeriesTagAggregated filterAggregate
                              INNER JOIN filterAggregate.tag filterTag
                              LEFT JOIN filterTag.translations filterTranslation
                                WITH filterTranslation.locale IN (:tagLocales)
                              WHERE filterAggregate.series = s
                                AND (
                                     filterTag.code IN (:tags)
                                     OR filterTranslation.slug IN (:tags)
                                    )';
            
            $queryBuilder->setParameter('tags', $tags)
                         ->setParameter('tagLocales', 
                                        \App\Service\TranslationLocale::candidates(
                                            $locale, 
                                            $defaultLocale
                                        ));
            
            if($matchMode === 'all'){
                $queryBuilder->andWhere('(' . $tagCountQuery . ') = :tagCount')
                             ->setParameter('tagCount', count($tags));
            } else {
                $queryBuilder->andWhere('(' . $tagCountQuery . ') > 0');
            }
        }

        $allowedSort = [
            'title' => 'localizedTitle',
            'updatedAt' => 's.updatedAt'
        ];

        $sortField = $allowedSort[$sort] ?? 's.updatedAt';
        $order = $order === 'ASC' ? 'ASC' : 'DESC';

        if ($sort === 'title') {
            $expression = \App\Service\LocalizedQuery::field($queryBuilder, 's', \App\Entity\SeriesTranslation::class, 'series', 'title', $locale, $defaultLocale);
                $queryBuilder->addSelect($expression.' AS HIDDEN localizedTitle');
        }

        $queryBuilder->orderBy($sortField, $order);

        $result = $paginationService->paginate($queryBuilder, $page, $limit);

        return $apiResponse->ok(
            array_map(fn($s) => $seriesTransformer->transform($s, $locale), $result['data']),
            'success.ok',
            $result['pagination']
        );
    }

    /**
     * Funcion que crea una nueva serie, recibe una solicitud HTTP POST con un JSON en el cuerpo de la solicitud,
     * valida que el JSON tenga los campos necesarios para crear una serie, si es valido crea la serie en la base de datos
     * y devuelve un JSON con un mensaje de exito, si no es valido devuelve un error 400 Bad Request.
     * @param CreateSeriesDTO $dto
     * @param EntityManagerInterface $entityManager
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */
    public function create(
        #[RequestDTO] CreateSeriesDTO $seriesDto,
        Request $request,
        TagRepository $tagRepository,
        SeriesTagAggregatorService $aggregator,
        LocaleResolver $localeResolver,
        SeriesTranslationService $seriesTranslationService,
        EntityManagerInterface $entityManager,
        ApiResponseService $apiResponse
    ): JsonResponse {

        $series = new Series();
        $series->setAgeRating($seriesDto->ageRating ?? CreateSeriesDTO::AGE_PG_13);
        $series->setIsPublished($seriesDto->isPublished);
        $series->setPoster($seriesDto->poster);
        $locale = $localeResolver->fromRequest($request);
        $seriesTranslationService->applyRequest($series, $request->toArray(), $locale);

        // validación de tags (si se proporcionan)
        if(!empty($seriesDto->tags)){
            $tags = $tagRepository->findByCanonicalOrLocalizedSlugs($seriesDto->tags, $locale);

            if(count($tags) !== count($seriesDto->tags)){
                return $apiResponse->badRequest("request.invalid_tags");
            }

            foreach($tags as $tag){
                $series->addTag($tag);
            }
        }

        /**
         * Se envuelve la persistencia de la serie y la reconstrucción del agregado de etiquetas en una transacción para asegurar que ambos procesos se completen correctamente.
         * Esto garantiza que si ocurre algún error durante la reconstrucción del agregado de etiquetas, la serie no se guardará en la base de datos, manteniendo la integridad de los datos.
         */
        $entityManager->wrapInTransaction(
            function(EntityManagerInterface $em) use ($series, $aggregator): void {
                $em->persist($series);

                // Genera el ID y guarda las relaciones de etiquetas antes de reconstruir el agregado
                $em->flush();

                // Usa los datos guardados dentro de la misma transacción para reconstruir el agregado de etiquetas
                $aggregator->rebuildForSeries($series);
            }
        );

        return $apiResponse->ok(['id' => $series->getId()], 'series.created');

    }

    /**
     * Funcion que muestra la informacion de una serie, recibe una solicitud HTTP GET con el id de la serie en la ruta,
     * consulta la base de datos para obtener la serie con el id especificado y devuelve un JSON con la informacion de la serie,
     * si no se encuentra la serie devuelve un error 404 Not Found.
     * @param Series|null $series
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */
    public function show(
        ?Series $series,
        Request $request,
        LocaleResolver $localeResolver,
        SeriesResponseTransformer $seriesTransformer,
        ApiResponseService $apiResponse
    ): JsonResponse
    {
        if (!$series) {
            throw new NotFoundException();
        }

        if (!$this->isGranted('ROLE_ADMIN') && !$this->isGranted('ROLE_SUPER_USER')) {
            if (!$series->isPublished() || !$this->visibility->allowsRating($series->getAgeRating())) {
               return $apiResponse->notFound('series.not_found');
            }
        }

        $locale = $localeResolver->fromRequest($request);

        return $apiResponse->ok($seriesTransformer->transform($series, $locale));
    }

    /**
     * Funcion que actualiza una serie, recibe una solicitud HTTP PUT con el id de la serie en la ruta y un JSON en el cuerpo de la solicitud,
     * valida que el JSON tenga los campos necesarios para actualizar una serie, si es valido actualiza la serie en la base de datos
     * y devuelve un JSON con un mensaje de exito, si no es valido devuelve un error 400 Bad Request, si no se encuentra la serie devuelve un error 404 Not Found.
     * @param Series|null $series
     * @param UpdateSeriesDTO $dto
     * @param EntityManagerInterface $entityManager
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */
    public function update(
        int $id,
        #[RequestDTO] UpdateSeriesDTO $seriesDto,
        Request $request,
        SeriesRepository $seriesRepository,
        TagRepository $tagRepository,
        SeriesTagAggregatorService $aggregator,
        LocaleResolver $localeResolver,
        SeriesTranslationService $seriesTranslationService,
        EntityManagerInterface $entityManager,
        ApiResponseService $apiResponse
    ): JsonResponse {

        $series = $seriesRepository->find($id);

        if (!$series) {
            return $apiResponse->notFound('series.not_found');
        }

        // Campos simples
        if ($seriesDto->ageRating !== null) {
            $series->setAgeRating($seriesDto->ageRating);
        }

        /*
         * Si el DTO tiene un valor para el poster, se actualiza el poster de la serie.
         * Si el DTO no tiene un valor para el poster, no se hace nada y se mantiene el poster actual de la serie.
         * Esto permite que el poster de la serie no se borre si no se proporciona un nuevo poster en la solicitud de actualización.
        */
        $payload = $request->toArray();
        if(array_key_exists('poster', $payload)) {
            $series->setPoster($seriesDto->poster);
        }

        if ($seriesDto->isPublished !== null) {
            $series->setIsPublished($seriesDto->isPublished);
        }

        $seriesTranslationService->applyRequest($series, $request->toArray(), $localeResolver->fromRequest($request));

        // Tags: reemplazo completo solo cuando se proporcionan
        if($seriesDto->tags !== null){
            //Evita que un valor repetido provoque un error de conteo en la reconstrucción del agregado de etiquetas
            $requestedTags = array_values(array_unique($seriesDto->tags));

            $tags = $tagRepository->findByCanonicalOrLocalizedSlugs(
                $requestedTags, 
                $localeResolver->fromRequest($request)
            );

            //Validar antes de modificar las asociaciones existentes
            if(count($tags) !== count($requestedTags)){
                return $apiResponse->badRequest('tag.not_found');
            }

            //usar los metodos de la entidad para mantener ambos lados de la relación sincronizados
            foreach($series->getTags()->toArray() as $existingTag){
                $series->removeTag($existingTag);
            }

            foreach($tags as $tag){
                $series->addTag($tag);
            }
        }

        /**
         * Se envuelve la actualización de la serie y la reconstrucción del agregado de etiquetas en una transacción para asegurar que ambos procesos se completen correctamente.
         * Esto garantiza que si ocurre algún error durante la reconstrucción del agregado de etiquetas, la serie no se actualizará en la base de datos, manteniendo la integridad de los datos.
         */
        $entityManager->wrapInTransaction(
            function(EntityManagerInterface $em) use ($series, $aggregator): void {
                
                $series->setUpdatedAt(new \DateTimeImmutable());

                // Genera el ID y guarda las relaciones de etiquetas antes de reconstruir el agregado
                $em->flush();

                // Usa los datos guardados dentro de la misma transacción para reconstruir el agregado de etiquetas
                $aggregator->rebuildForSeries($series);
            }
        );

        return $apiResponse->ok(
            ['id' => $series->getId()],
            'series.updated'
        );

    }

    /**
     * Funcion que elimina una serie, recibe una solicitud HTTP DELETE con el id de la serie en la ruta,
     * consulta la base de datos para obtener la serie con el id especificado, si se encuentra elimina la serie de la base de datos
     * y devuelve un JSON con un mensaje de exito, si no se encuentra la serie devuelve un error 404 Not Found.
     * 
     * Programa la limpieza de todas sus fuentes antes del borrado por cascada, dentro de una unica transacción
     * @param Series|null $series
     * @param EntityManagerInterface $entityManager
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */
    public function delete(
        ?Series $series,
        EntityManagerInterface $entityManager,
        ApiResponseService $apiResponse,
        VideoSourceRetirement $retirement,
    ): JsonResponse {
        /*
        if (!$series) {
            throw new NotFoundException();
        }

        $entityManager->remove($series);
        $entityManager->flush();

        return $apiResponse->ok(null, 'success.ok');
        */

        if ($series === null) {
            throw new NotFoundException();
        }

        $seriesId = (int) $series->getId();

        $deleted = $entityManager->wrapInTransaction(
            function (EntityManagerInterface $em) use (
                $series,
                $seriesId,
                $retirement,
            ): bool {
                $db = $em->getConnection();

                $exists = $db->fetchOne(
                    'SELECT id
                    FROM series
                    WHERE id = ?
                    FOR UPDATE',
                    [$seriesId]
                );

                if ($exists === false) {
                    return false;
                }

                $em->refresh($series);

                $seasonIds = $db->fetchFirstColumn(
                    'SELECT id
                    FROM season
                    WHERE series_id = ?
                    ORDER BY id
                    FOR UPDATE',
                    [$seriesId]
                );

                foreach ($seasonIds as $seasonId) {
                    $videoIds = $db->fetchFirstColumn(
                        'SELECT id
                        FROM video
                        WHERE season_id = ?
                        ORDER BY id
                        FOR UPDATE',
                        [(int) $seasonId]
                    );

                    foreach ($videoIds as $videoId) {
                        $retirement->retireForVideo((int) $videoId);
                    }
                }

                $em->remove($series);
                $em->flush();

                return true;
            }
        );

        if (!$deleted) {
            throw new NotFoundException();
        }

        return $apiResponse->ok(null, 'success.ok');
    }


    /**
     * Funcion que proporciona una vista previa de la eliminación de una serie, recibe una solicitud HTTP GET con el id de la serie en la ruta,
     * consulta la base de datos para obtener la serie con el id especificado, si se encuentra devuelve un JSON con la informacion de la serie,
     * incluyendo el numero de temporadas y videos asociados, si no se encuentra la serie devuelve un error 404 Not Found.
     * @param int $id
     * @param Request $request
     * @param SeriesRepository $seriesRepository
     * @param LocaleResolver $localeResolver
     * @param EntityManagerInterface $entityManager
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */
    public function deletionPreview(
        int $id,
        Request $request,
        SeriesRepository $seriesRepository,
        LocaleResolver $localeResolver,
        EntityManagerInterface $entityManager,
        ApiResponseService $apiResponse
    ): JsonResponse {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $series = $seriesRepository->find($id);
        if (!$series) {
            return $apiResponse->notFound('series.not_found');
        }

        $locale = $localeResolver->fromRequest($request);
        $translation = $series->getTranslation(
            $locale,
            $localeResolver->getDefaultLocale()
        );
        $title = $translation?->getTitle() ?? $this->translator->trans(
            'untitled', [], 'series_deletion', $locale
        );

        // DISTINCT evita contar varias veces una temporada con varios videos.
        // LEFT JOIN incluye temporadas vacías y series sin temporadas.
        $counts = $entityManager->createQueryBuilder()
                                ->select('COUNT(DISTINCT season.id) AS seasonCount')
                                ->addSelect('COUNT(DISTINCT video.id) AS videoCount')
                                ->from(Series::class, 'series')
                                ->leftJoin('series.seasons', 'season')
                                ->leftJoin('season.videos', 'video')
                                ->where('series.id = :id')
                                ->setParameter('id', $id)
                                ->getQuery()
                                ->getSingleResult();

        $seasonCount = (int) $counts['seasonCount'];
        $videoCount = (int) $counts['videoCount'];

        $response = $apiResponse->ok([
            'id'                  => $series->getId(),
            'title'               => $title,
            'locale'              => $locale,
            'resolvedLocale'      => $translation?->getLocale(),
            'seasonCount'         => $seasonCount,
            'videoCount'          => $videoCount,
            'confirmationMessage' => $this->translator->trans(
                'confirmation',
                [
                    'title'       => $title,
                    'seasonCount' => $seasonCount,
                    'videoCount'  => $videoCount,
                ],
                'series_deletion',
                $locale
            ),
        ]);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
