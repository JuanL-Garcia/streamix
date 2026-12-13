<?php

/** Construye el catálogo visible con publicación, clasificación de edad y filtros de búsqueda. */

namespace App\Controller\Catalog;

use App\Entity\{User, Series};
use App\Service\{LocaleResolver, SeriesResponseTransformer};
use Doctrine\DBAL\{ArrayParameterType, Connection};
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\{Request, JsonResponse};
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class CatalogController extends AbstractController
{
    public const GENRES = [
        'action' => ['accion', 'acción', 'action'],
        'comedy' => ['comedia', 'comedy'],
        'drama' => ['drama'],
        'science-fiction' => ['ciencia-ficcion', 'ciencia ficción', 'science-fiction', 'sci-fi'],
        'horror' => ['terror', 'horror'],
        'anime' => ['anime'],
        'documentary' => ['documental', 'documentary'],
        'romance' => ['romance'],
        'adventure' => ['aventura', 'adventure'],
    ];
    public function __construct(
        private readonly Connection $db,
        private readonly EntityManagerInterface $em,
        private readonly LocaleResolver $locales,
        private readonly SeriesResponseTransformer $transformer,
    ) {}

    public function home(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if (!$user) {
            return $this->json([], 401);
        }
        $locale = $this->locales->fromRequest($request);
        // La publicación y la preferencia de edad se aplican antes de cualquier filtro opcional.
        $where =
            's.is_published = 1 AND EXISTS (SELECT 1 FROM season visible_season WHERE visible_season.series_id = s.id AND visible_season.is_published = 1)' .
            ($user->isAdultContentEnabled() ? '' : ' AND s.age_rating <> 18');
        $release =
            'GREATEST(s.updated_at, COALESCE((SELECT MAX(se.updated_at) FROM season se WHERE se.series_id = s.id AND se.is_published = 1), s.updated_at))';
        // Los destacados y el historial conservan la visibilidad base, sin los filtros de búsqueda.
        $base = $where;
        $params = [];
        $types = [];
        $search = trim(mb_substr($request->query->getString('search'), 0, 200));
        if ($search !== '') {
            $where .=
                ' AND EXISTS (SELECT 1 FROM series_translation st WHERE st.series_id = s.id AND (LOWER(st.title) LIKE LOWER(:search) OR LOWER(st.description) LIKE LOWER(:search) OR LOWER(st.slug) LIKE LOWER(:search)))';
            $params['search'] = '%' . $search . '%';
        }
        $genre = $request->query->getString('genre');
        if ($genre === 'adult') {
            $where .= ' AND s.age_rating = 18';
        } elseif (isset(self::GENRES[$genre])) {
            $where .=
                ' AND EXISTS (SELECT 1 FROM series_tag_aggregated a JOIN tag t ON t.id = a.tag_id LEFT JOIN tag_translation tt ON tt.tag_id = t.id WHERE a.series_id = s.id AND (LOWER(t.code) IN (:genres) OR LOWER(tt.slug) IN (:genres) OR LOWER(tt.name) IN (:genres)))';
            $params['genres'] = self::GENRES[$genre];
            $types['genres'] = ArrayParameterType::STRING;
        } elseif ($genre !== '') {
            return $this->json(['code' => 'INVALID_GENRE'], 400);
        }
        $age = $request->query->getString('ageRating');
        if ($age !== '') {
            if (!in_array($age, ['0', '7', '13', '17', '18'], true)) {
                return $this->json(['code' => 'INVALID_RATING'], 400);
            }
            $where .= ' AND s.age_rating = :age';
            $params['age'] = (int) $age;
        }
        // Las etiquetas se comparan por código o slug y conservan el modo de coincidencia solicitado.
        $tags = array_values(array_unique(array_filter($request->query->all('tags'), 'is_string')));
        if ($tags) {
            $where .=
                ' AND (SELECT COUNT(DISTINCT t.id) FROM series_tag_aggregated a JOIN tag t ON t.id = a.tag_id LEFT JOIN tag_translation tt ON tt.tag_id = t.id AND tt.locale IN (:tagLocales) WHERE a.series_id = s.id AND (t.code IN (:tags) OR tt.slug IN (:tags))) ' .
                ($request->query->get('match') === 'any' ? '> 0' : '= :tagCount');
            $params['tags'] = $tags;
            $types['tags'] = ArrayParameterType::STRING;
            $params['tagLocales'] = \App\Service\TranslationLocale::candidates(
                $locale,
                $this->locales->getDefaultLocale(),
            );
            $types['tagLocales'] = ArrayParameterType::STRING;
            if ($request->query->get('match') !== 'any') {
                $params['tagCount'] = count($tags);
            }
        }
        $page = max(1, $request->query->getInt('page', 1));
        $limit = $request->query->getInt('limit', 12);
        if (!in_array($limit, [10, 12, 24, 25, 48, 50], true)) {
            $limit = 12;
        }
        $total = (int) $this->db->fetchOne(
            'SELECT COUNT(*) FROM series s WHERE ' . $where,
            $params,
            $types,
        );
        $pages = (int) ceil($total / $limit);
        $page = min($page, max(1, $pages));
        $order = $request->query->get('order') === 'ASC' ? 'ASC' : 'DESC';
        $sort = $release;
        if ($request->query->get('sort') === 'title') {
            $sort =
                '(SELECT st.title FROM series_translation st WHERE st.series_id = s.id ORDER BY (st.locale = :locale) DESC, (st.locale = :fallback) DESC, st.id ASC LIMIT 1)';
            $params['locale'] = $locale;
            $params['fallback'] = $this->locales->getDefaultLocale();
        }
        $rows = $this->db->fetchAllAssociative(
            'SELECT s.id, ' .
                $release .
                ' AS published_at FROM series s WHERE ' .
                $where .
                ' ORDER BY ' .
                $sort .
                ' ' .
                $order .
                ', s.id ' .
                $order .
                ' LIMIT ' .
                $limit .
                ' OFFSET ' .
                ($page - 1) * $limit,
            $params,
            $types,
        );
        $featured = $this->db->fetchAllAssociative(
            'SELECT s.id, ' .
                $release .
                ' AS published_at FROM series s WHERE ' .
                $base .
                ' ORDER BY published_at DESC, s.id DESC LIMIT 3',
        );
        $serialize = fn(array $row) => $this->transformer->transform(
            $this->em->find(Series::class, (int) $row['id']),
            $locale,
        ) + ['publishedAt' => $row['published_at']];
        // Continuar viendo requiere avance pendiente y una fuente preparada dentro de contenido publicado.
        $continue = $this->db->fetchAllAssociative(
            'SELECT s.id, p.progress_seconds, v.public_id, v.episode_number, COALESCE(NULLIF(src.duration_seconds, 0), v.duration) AS duration, v.thumbnail, se.season_number FROM progress p JOIN video v ON v.id = p.video_id JOIN season se ON se.id = v.season_id JOIN series s ON s.id = se.series_id JOIN video_source src ON src.id = v.current_source_id AND src.video_id = v.id WHERE p.user_id = ? AND p.completed = 0 AND p.progress_seconds > 0 AND se.is_published = 1 AND ' .
                $base .
                " AND src.status = 'ready' AND src.playback_storage_key IS NOT NULL AND TRIM(src.playback_storage_key) <> '' ORDER BY p.updated_at DESC, p.id DESC LIMIT 20",
            [$user->getId()],
        );
        return $this->json(
            [
                'featured' => array_map($serialize, $featured),
                'continueWatching' => array_map(
                    fn(array $row) => $serialize($row + ['published_at' => null]) + [
                        'videoPublicId' => $row['public_id'],
                        'episodeNumber' => (int) $row['episode_number'],
                        'seasonNumber' => (int) $row['season_number'],
                        'positionSeconds' => (int) $row['progress_seconds'],
                        'duration' => (int) $row['duration'],
                        'thumbnail' => $row['thumbnail'],
                    ],
                    $continue,
                ),
                'data' => array_map($serialize, $rows),
                'pagination' => [
                    'page' => $page,
                    'limit' => $limit,
                    'total' => $total,
                    'pages' => $pages,
                ],
                'adultContentEnabled' => $user->isAdultContentEnabled(),
            ],
            200,
            ['Cache-Control' => 'private, no-store'],
        );
    }
}
