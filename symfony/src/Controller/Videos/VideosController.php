<?php
namespace App\Controller\Videos;
use App\Attribute\RequestDTO;
use App\DTO\Videos\{CreateVideoDTO, UpdateVideoDTO};
use App\Entity\{User, Video};
use App\Repository\{VideoRepository, SeasonRepository};
use App\Service\{ApiResponseService, VideoTranslationService, 
                 LocaleResolver, PaginationService, 
                 VideoResponseTransformer, SeriesTagAggregatorService, VideoSourceRetirement};
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\{JsonResponse, Request};
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

class VideosController extends AbstractController
{

    public function __construct(
        private EntityManagerInterface $entityManager, 
        private VideoRepository $videoRepository, 
        private SeasonRepository $seasonRepository,
        private VideoTranslationService $translations, 
        private LocaleResolver $locales,
        private VideoResponseTransformer $transformer, 
        private \App\Service\VideoMarkers $markers,
        private readonly \App\Service\ContentVisibility $visibility, private ApiResponseService $apiResponse
    ) {}


    private function payload(Video $video, Request $request): array {
        $user = $this->getUser();
        return $this->transformer->transform(
            $video, 
            $user instanceof User ? $user : null, 
            $this->locales->fromRequest($request)
        );
    }


    public function list(Request $request, PaginationService $pagination): JsonResponse {

        $seasonId = $this->positiveQueryInteger($request, 'seasonId');
        $page     = $this->positiveQueryInteger($request, 'page', 1);
        $limit    = $this->positiveQueryInteger($request, 'limit', 10);

        $queryBuilder = $this->videoRepository
                             ->createQueryBuilder('v')
                             ->join('v.season', 's')
                             ->join('s.series', 'parent')
                             ->orderBy('v.episodeNumber', 'ASC')
                             ->addOrderBy('v.id', 'ASC');
        
        if(!$this->isGranted('ROLE_ADMIN')){
            $queryBuilder->andWhere('s.isPublished = true AND parent.isPublished = true');
            if (!$this->visibility->allowsAdult()) $queryBuilder->andWhere('parent.ageRating <> 18');
        }

        if($seasonId !== null){
            $queryBuilder->andWhere('s.id = :seasonId')
                         ->setParameter('seasonId', $seasonId);
        }

        $result = $pagination->paginate($queryBuilder, $page, $limit);

        return  $this->apiResponse->ok(
            array_map(
                fn(Video $video) => $this->payload($video, $request),
                $result['data']
            ),
            'success.ok',
            $result['pagination']
        );
    }

    public function show(int $id, Request $request): JsonResponse {

        return $this->videoDetailResponse(
            $this->videoRepository->find($id),
            $request
        );

        /*
        $video = $this->videoRepository->find($id);
        
        if($video === null){
            return $this->apiResponse->notFound();
        }

        if(!$this->isGranted('ROLE_ADMIN')){
            $season = $video->getSeason();
            $series = $season?->getSeries();

            if($season === null || $series === null ||
               !$season->isPublished() || !$series->isPublished() || !$this->visibility->allowsRating($series->getAgeRating())){

               return $this->apiResponse->notFound();

            }
        }

        return $this->apiResponse->ok(
            $this->payload($video, $request)
        );
        */

    }

    public function showByPublicId(
        string $publicId,
        Request $request
    ): JsonResponse {

        $video = $this->videoRepository->findOneBy(['publicId' => strtolower($publicId)]);

        return $this->videoDetailResponse($video, $request);
    }

    public function create(#[RequestDTO] CreateVideoDTO $dto, Request $request): JsonResponse
    {
        $season = $this->seasonRepository->find($dto->seasonId);

        if(!$season){
            return $this->apiResponse->notFound();
        }

        $video = (new Video())->setSeason($season)
                              ->setEpisodeNumber($dto->episodeNumber)
                              ->setFilepath($dto->filepath)
                              ->setDuration($dto->duration)
                              ->setThumbnail($dto->thumbnail)
                              ->setCreatedAt(new \DateTimeImmutable())
                              ->setUpdatedAt(new \DateTimeImmutable());
        
        $this->translations->applyRequest(
            $video, 
            $request->toArray(), 
            $this->locales->fromRequest($request)
        );

        $this->markers->apply($video, $request->toArray(), $dto->duration);
        $this->entityManager->persist($video);
        $this->entityManager->flush();
        
        return $this->apiResponse->ok($this->payload($video, $request));
    }

    public function update(
        int $id, 
        #[RequestDTO] UpdateVideoDTO $dto, 
        Request $request,
        SeriesTagAggregatorService $aggregator
    ): JsonResponse {

        $video = $this->videoRepository->find($id);

        if(!$video){
            return $this->apiResponse->notFound();
        }

        $previousSeries = $video->getSeason()->getSeries();
        $targetSeason = $video->getSeason();

        if($dto->seasonId !== null){
            $targetSeason = $this->seasonRepository->find($dto->seasonId);

            if(!$targetSeason){
                return $this->apiResponse->notFound();
            }
        }

        $targetSeries = $targetSeason->getSeries();
        $seriesChanged = $previousSeries->getId() !== $targetSeries->getId();
        $payload = $request->toArray();
        $locale = $this->locales->fromRequest($request);
        $this->markers->apply($video, $payload, $dto->duration);
        
        $this->entityManager->wrapInTransaction(function () use (
            $video,
            $dto,
            $targetSeason,
            $previousSeries,
            $targetSeries,
            $seriesChanged,
            $payload,
            $locale,
            $aggregator
        ): void {
            $video->setSeason($targetSeason);

            foreach(['episodeNumber', 'filepath', 'duration'] as $field){
                if($dto->$field !== null){
                    $setter = 'set'.ucfirst($field);
                    $video->$setter($dto->$field);
                }
            }

            if(array_key_exists('thumbnail', $payload)){
                $video->setThumbnail($dto->thumbnail);
            }

            $this->translations->applyRequest($video, $payload, $locale);

            $video->setUpdatedAt(new \DateTimeImmutable());

            //El agregador consulta la BD: debe ver la nueva temporada
            //Este flush sigue dentro de la transaccion
            $this->entityManager->flush();

            if($seriesChanged){
                $aggregator->rebuildForSeries($previousSeries);
                $aggregator->rebuildForSeries($targetSeries);
            }
        });

        return $this->apiResponse->ok($this->payload($video, $request));

    }

    /**
     * Elimina el video y sus dependencias y reconstruye las etiquetas de la serie
     * Si alguna operación falla, revierte todos los cambios en la BD.
     */
    public function delete(
        int $id, 
        SeriesTagAggregatorService $aggregator, 
        VideoSourceRetirement $retirement
    ): JsonResponse {

        $video = $this->videoRepository->find($id);
        
        if(!$video){
            return $this->apiResponse->notFound();
        }

        // Conservar la serie antes de eliminar el video
        $series = $video->getSeason()->getSeries();

        $this->entityManager->wrapInTransaction(
            function(EntityManagerInterface $entityManager) use (
                $video,
                $series,
                $aggregator,
                $retirement
            ): void {

                $db = $entityManager->getConnection();
                $db->fetchOne('SELECT id FROM video WHERE id = ? FOR UPDATE', [$video->getId()]);

                $sourcePublicIds = $db->fetchFirstColumn(
                    'SELECT public_id
                     FROM video_source
                     WHERE video_id = ?
                     ORDER BY id
                     FOR UPDATE',
                     [$video->getId()]
                );

                foreach ($sourcePublicIds as $sourcePublicId) {
                    $retirement->retire($sourcePublicId);
                }

                $entityManager->remove($video);

                // Ejecutar el borrado antes de que el agregador consulte la BD
                // El flush todavia no confirma la transacción exterior.
                $entityManager->flush();
                $aggregator->rebuildForSeries($series);
            }
        );
        /*
        $this->entityManager->remove($video);
        $this->entityManager->flush();
        */

        return $this->apiResponse->ok();
        
    }

    /**
     * Lee un entero positivo de la query.
     * Usa el valor predeterminado únicamente si el parámetro está ausente.
     */
    private function positiveQueryInteger(Request $request, string $name, ?int $default = null){
        
        $parameters = $request->query->all();

        if(!array_key_exists($name, $parameters)){
            return $default;
        }

        $raw = $parameters[$name];

        if(!is_string($raw) || preg_match('/^[1-9][0-9]*$/D', $raw) !== 1){
            throw new BadRequestHttpException(
                sprintf('Query parameter "%s" must be a positive integer.', $name)
            );
        }

        $value = filter_var(
            $raw, 
            FILTER_VALIDATE_INT, 
            [
                'options' => ['min_rage' => 1]
            ]
        );

        if($value === false){
            throw new BadRequestHttpException(
                sprintf('Query parameter "%s" exceeds the supported range.', $name)
            );
        }

        return $value;

    }

    /**
     * Aplica la misma visibilidad para consultas por Id y UUID
     */
    private function videoDetailResponse(?Video $video, Request $request): JsonResponse {

        if($video === null){
            return $this->apiResponse->notFound();
        }

        if(!$this->isGranted('ROLE_ADMIN')){
            $season = $video->getSeason();
            $series = $season?->getSeries();

            if($season === null || $series === null || 
               !$season->isPublished() || !$series->isPublished() || !$this->visibility->allowsRating($series->getAgeRating())){
                
               return $this->apiResponse->notFound();

            }
        }

        return $this->apiResponse->ok($this->payload($video, $request));
    }
}
