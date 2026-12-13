<?php

namespace App\Controller\Tags;


use App\Attribute\RequestDTO;
use App\DTO\Tags\CreateTagsDTO;
use App\DTO\Tags\UpdateTagsDTO;
use App\Entity\Tag;
use App\Entity\Tags;
use App\Repository\TagRepository;
use App\Service\ApiResponseService;
use App\Service\LocaleResolver;
use App\Service\SeriesTagAggregatorService;
use App\Service\TagResponseTransformer;
use App\Service\DTOMapper;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Validator\ValidatorInterface;
use Symfony\Contracts\Translation\TranslatorInterface;
use App\Exception\NotFoundException;
use App\Service\TagService;

/**
 * Controlador encargado de manejar las rutas relacionadas con las etiquetas, como listar todas las etiquetas,
 * crear una nueva etiqueta, mostrar la informacion de una etiqueta, actualizar una etiqueta y eliminar una etiqueta.
 * Recibe solicitudes HTTP GET, POST, PUT y DELETE, valida los datos recibidos y devuelve respuestas JSON
 * con la informacion de las etiquetas o mensajes de exito o error.
 */
class TagsController extends AbstractController
{

    public function __construct(private TranslatorInterface $translator)
    {
    }

    /**
     * Funcion que lista todas las etiquetas, recibe una solicitud HTTP GET con parametros de paginacion, busqueda y ordenamiento,
     * consulta la base de datos para obtener las etiquetas que coincidan con los parametros recibidos y devuelve un JSON con la informacion de las etiquetas y los datos de paginacion.
      * @param Request $request
      * @param TagRepository $tagsRepository
      * @param PaginationService $paginationService
      * @param ApiResponseService $apiResponse
      * @return JsonResponse
     */
    public function list(
        Request $request,
        TagRepository $tagsRepository,
        \App\Service\PaginationService $paginationService,
        LocaleResolver $localeResolver,
        TagResponseTransformer $tagTransformer,
        \App\Service\ApiResponseService $apiResponse
    ): JsonResponse {

        $page = (int) $request->query->get('page', 1);
        $limit = min(100, max(1, (int) $request->query->get('limit', 10)));

        $search = $request->query->get('search');
        $sort = $request->query->get('sort', 'updatedAt');
        $order = strtoupper($request->query->get('order', 'DESC'));
        $order = $order === 'ASC' ? 'ASC' : 'DESC';
        $locale = $localeResolver->fromRequest($request);
        $defaultLocale = $localeResolver->getDefaultLocale();

        $queryBuilder = $tagsRepository->createQueryBuilder('t')
            ->select('DISTINCT t');

        if ($search) {
            $queryBuilder->leftJoin('t.translations', 'ttSearch');
            $queryBuilder->andWhere(
                '(LOWER(t.code) LIKE LOWER(:search) OR LOWER(ttSearch.name) LIKE LOWER(:search) OR LOWER(ttSearch.slug) LIKE LOWER(:search))'
            )->setParameter('search', "%{$search}%");
        }

        $allowedSort = [
            'name'      => 'localizedName',
            'updatedAt' => 't.updatedAt',
            'popular'   => 'usageCount'
        ];

        $sortField = $allowedSort[$sort] ?? 't.updatedAt';

        if ($sort === 'popular') {
            $queryBuilder
                ->addSelect('COUNT(sta.tag) AS HIDDEN usageCount')
                ->leftJoin(
                    \App\Entity\SeriesTagAggregated::class,
                    'sta',
                    'WITH',
                    'sta.tag = t'
                )
                ->groupBy('t.id')
                ->orderBy('usageCount', $order);

        } else {
            if ($sort === 'name') {
                $expression = \App\Service\LocalizedQuery::field($queryBuilder, 't', \App\Entity\TagTranslation::class, 'tag', 'name', $locale, $defaultLocale);
                $queryBuilder->addSelect($expression.' AS HIDDEN localizedName');
            }

            $queryBuilder->orderBy($sortField, $order);
        }
        $result = $paginationService->paginate($queryBuilder, $page, $limit);

        return $apiResponse->ok(
            array_map(fn($t) => $tagTransformer->transform($t, $locale), $result['data']),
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
        #[RequestDTO] CreateTagsDTO $tagsDto,
        Request $request,
        LocaleResolver $localeResolver,
        TagResponseTransformer $tagTransformer,
        TagService $tagService,
        ApiResponseService $apiResponse
    ): JsonResponse {

        $locale = $localeResolver->fromRequest($request);
        $tag = $tagService->create($tagsDto->name, $tagsDto->translations, $locale, $tagsDto->code);


        return $apiResponse->ok($tagTransformer->transform($tag, $locale), 'tags.created');
    }

    /**
     * Funcion que muestra la informacion de una serie, recibe una solicitud HTTP GET con el id de la serie en la ruta,
     * consulta la base de datos para obtener la serie con el id especificado y devuelve un JSON con la informacion de la serie,
     * si no se encuentra la serie devuelve un error 404 Not Found.
     * @param Tag|null $tag
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */

    public function show(
        ?Tag $tag,
        Request $request,
        LocaleResolver $localeResolver,
        TagResponseTransformer $tagTransformer,
        ApiResponseService $apiResponse
    ): JsonResponse
    {
        if (!$tag) {
            throw new NotFoundException();
        }
        $locale = $localeResolver->fromRequest($request);

        return $apiResponse->ok($tagTransformer->transform($tag, $locale));
    }

    /**
     * Funcion que actualiza una serie, recibe una solicitud HTTP PUT con el id de la serie en la ruta y un JSON en el cuerpo de la solicitud,
     * valida que el JSON tenga los campos necesarios para actualizar una serie, si es valido actualiza la serie en la base de datos
     * y devuelve un JSON con un mensaje de exito, si no es valido devuelve un error 400 Bad Request, si no se encuentra la serie devuelve un error 404 Not Found.
     * @param Tag|null $tag
     * @param UpdateTagsDTO $dto
     * @param EntityManagerInterface $entityManager
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */

    public function update(
        int $id,
        #[RequestDTO] UpdateTagsDTO $tagsDto,
        Request $request,
        LocaleResolver $localeResolver,
        TagRepository $tagRepository,
        TagService $tagService,
        ApiResponseService $apiResponse
    ): JsonResponse {

        $tag = $tagRepository->find($id);

        if (!$tag) {
            return $apiResponse->notFound('tag.not_found');
        }

        $updateTag = $tagService->update(
            $tag,
            $tagsDto->name,
            $tagsDto->translations,
            $localeResolver->fromRequest($request),
            $tagsDto->code
        );

        return $apiResponse->ok(
            ['id' => $updateTag->getId()],
            'tag.updated'
        );

    }

    /**
     * Funcion que elimina una serie, recibe una solicitud HTTP DELETE con el id de la serie en la ruta,
     * consulta la base de datos para obtener la serie con el id especificado, si se encuentra elimina la serie de la base de datos
     * y devuelve un JSON con un mensaje de exito, si no se encuentra la serie devuelve un error 404 Not Found.
     * @param Series|null $series
     * @param EntityManagerInterface $entityManager
     * @param ApiResponseService $apiResponse
     * @return JsonResponse
     */

    public function delete(
        ?Tag $tag,
        EntityManagerInterface $entityManager,
        ApiResponseService $apiResponse
    ): JsonResponse {

        if (!$tag) {
             return $apiResponse->notFound('tag.not_found');
        }

        $entityManager->remove($tag);
        $entityManager->flush();

        return $apiResponse->ok(null, 'success.ok');
    }

}
