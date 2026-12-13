<?php
namespace App\Controller\Catalog;

use App\Entity\{Series, User};
use App\Service\{LocaleResolver, SeriesResponseTransformer};
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\{JsonResponse, Request};
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * Clase que maneja la vista de detalles de una serie
 * de la aplicación.
 *
 */
final class SeriesDetailController extends AbstractController
{
    /**
     * Constructor de la clase.
     *
     * @param Connection $db
     * @param EntityManagerInterface $entityManager
     * @param LocaleResolver $locales
     * @param SeriesResponseTransformer $transformer
     */
    public function __construct(
        private readonly Connection $db,
        private readonly EntityManagerInterface $entityManager,
        private readonly LocaleResolver $locales,
        private readonly SeriesResponseTransformer $transformer) {}


    /**
     * Función que se encarga de obtener la serie
     * @param int $id
     * @param User $user
     * @return JsonResponse
     */
    private function visible(int $id, ?User $user): ?Series{
        // Verifica si el usuario está autenticado
        if (!$user){
            return null;
        }

        // Obtiene la serie
        $series = $this->entityManager->find(Series::class, $id);

        //verifica si la serie ya existe, si está publicada y si el usuario tiene permiso para ver contenido no apto para adultos
        return $series &&
               $series->isPublished() &&
               (
                    $series->getAgeRating() !== Series::AGE_NC17 ||
                    $user->isAdultContentEnabled()
               )
               ? $series
               : null;
    }

    /**
     * Función que devuelve una respuesta JSON
     * @param array $body
     * @param int $status
     * @return JsonResponse
     */
    private function reply(array $body, int $status = 200): JsonResponse{
        // Devuelve una respuesta JSON con el cuerpo y el estado especificados
        return $this->json(
            $body,
            $status,
            ['Cache-Control' => 'private, no-store']
        );
    }


    /**
     * Función que obtiene los episodios vecinos de una serie
     * @param string $videoPublicId
     * @param Request $request
     * @param User $user
     * @return JsonResponse
     */
    public function navigation(string $videoPublicId, Request $request, #[CurrentUser] ?User $user): JsonResponse{

        if (!$user){
            return $this->reply(['code' => 'NOT_FOUND'], 401);
        }

        // Busca el video en la base de datos
        $current = $this->db->fetchAssociative(
            "SELECT
                v.id,
                v.episode_number,
                se.id AS season_id,
                se.season_number,
                se.series_id
             FROM video v
             JOIN season se ON se.id = v.season_id
             JOIN video_source src ON src.id = v.current_source_id AND src.video_id = v.id
             WHERE
                v.public_id = ? AND
                se.is_published = 1 AND
                src.status = 'ready' AND
                src.playback_storage_key IS NOT NULL AND
                TRIM(src.playback_storage_key) <> ''",
            [strtolower($videoPublicId)]
        );

        // Verifica si el video y la serie existen y están publicados
        if (!$current || !($series = $this->visible((int) $current['series_id'], $user))){
            return $this->reply(['code' => 'NOT_FOUND'], 404);
        }

        $locale = $this->locales->fromRequest($request);

        // Define una función para obtener el episodio siguiente o anterior
        $neighbor = function(bool $next) use ($current, $locale): ?array {
            $comparison = $next ? '>' : '<';
            $order = $next ? 'ASC' : 'DESC';
            $row = $this->db->fetchAssociative(
                "SELECT
                    v.public_id,
                    v.episode_number,
                    v.thumbnail,
                    COALESCE(NULLIF(src.duration_seconds, 0), v.duration) AS duration,
                    se.season_number,
                    st.name AS season_name,
                    vt.title
                 FROM video v
                 JOIN season se ON se.id = v.season_id
                 JOIN video_source src ON src.id = v.current_source_id AND src.video_id = v.id
                 LEFT JOIN season_translation st ON st.season_id = se.id AND st.locale = ?
                 LEFT JOIN video_translation vt ON vt.video_id = v.id AND vt.locale = ?
                 WHERE
                    se.series_id = ? AND
                    se.is_published = 1 AND
                    src.status = 'ready' AND
                    src.playback_storage_key IS NOT NULL AND
                    TRIM(src.playback_storage_key) <> '' AND
                    (se.season_number, se.id, v.episode_number, v.id) $comparison (?, ?, ?, ?)
                 ORDER BY se.season_number $order, se.id $order, v.episode_number $order, v.id $order
                 LIMIT 1",
                [
                    $locale,
                    $locale,
                    $current['series_id'],
                    $current['season_number'],
                    $current['season_id'],
                    $current['episode_number'],
                    $current['id']
                ]
            );

            return $row ?
                [
                    'publicId'      => $row['public_id'],
                    'episodeNumber' => (int) $row['episode_number'],
                    'seasonNumber'  => (int) $row['season_number'],
                    'seasonName'    => $row['season_name'],
                    'title'         => $row['title'],
                    'thumbnail'     => $row['thumbnail'],
                    'duration'       => (int) $row['duration']
                ]
                : null;
        };

        //Devuelve los episodios enterior y siguiente
        //return $this->reply(['previous' => $neighbor(false), 'next' => $neighbor(true)]);
        $counts = $this->db->fetchAssociative(
            'SELECT (SELECT COUNT(*) FROM season WHERE series_id = ?) AS seasons,
                (SELECT COUNT(*) FROM video v JOIN season se ON se.id = v.season_id WHERE se.series_id = ?) AS episodes',
            [$current['series_id'], $current['series_id']]
        );
        $episodeTitle = $this->db->fetchOne('SELECT title FROM video_translation WHERE video_id = ? AND locale = ?', [$current['id'], $locale]);
        $descriptions = $this->db->fetchAssociative(
            'SELECT vt.description AS episode_description, st.description AS season_description, srt.description AS series_description
             FROM video v JOIN season se ON se.id = v.season_id
             LEFT JOIN video_translation vt ON vt.video_id = v.id AND vt.locale = ?
             LEFT JOIN season_translation st ON st.season_id = se.id AND st.locale = ?
             LEFT JOIN series_translation srt ON srt.series_id = se.series_id AND srt.locale = ?
             WHERE v.id = ?', [$locale, $locale, $locale, $current['id']]
        );
        $description = null;
        foreach (['episode_description', 'season_description', 'series_description'] as $field) {
            if (is_string($descriptions[$field] ?? null) && trim($descriptions[$field]) !== '') {
                $description = trim($descriptions[$field]); break;
            }
        }
        $published = $this->db->fetchAssociative(
            'SELECT COUNT(DISTINCT se.id) AS seasons, COUNT(v.id) AS episodes FROM season se
             LEFT JOIN video v ON v.season_id = se.id WHERE se.series_id = ? AND se.is_published = 1', [$current['series_id']]
        );
        $payload = [
            'pauseInfo' => [
                'title' => $series->getLocalizedTitle($locale, $this->locales->getDefaultLocale()),
                'ageLabel' => $series->getAgeRatingLabel(),
                'seasonCount' => (int) $published['seasons'], 'episodeCount' => (int) $published['episodes'],
                'description' => $description,
                'tags' => array_map(fn($tag) => ['code' => $tag->getCode(), 'name' => $tag->getLocalizedName($locale, $this->locales->getDefaultLocale()) ?? $tag->getCode()], $series->getTags()->toArray()),
            ],
            'nowPlaying'  => [
                'seriesTitle' => $series->getLocalizedTitle($locale, $this->locales->getDefaultLocale()),
                'seasonNumber' => (int) $current['season_number'],
                'episodeNumber' => (int) $current['episode_number'],
                'episodeTitle' => $episodeTitle ?: null,
                'isMovie' => (int) $counts['seasons'] === 1 && (int) $counts['episodes'] === 1,
            ],
            'seriesId'  => (int) $current['series_id'],
            'previous' => $neighbor(false),
            'next'     => $neighbor(true),
        ];

        //la lista completa se consulta únicamente cuando abrimos el panel de episodios
        if($request->query->getBoolean('includeEpisodes')){
            $rows = $this->db->fetchAllAssociative(
                "SELECT
                    se.id AS season_id,
                    se.season_number,
                    st.name AS season_name,
                    v.public_id,
                    v.episode_number,
                    v.thumbnail,
                    vt.title,
                    COALESCE(NULLIF(src.duration_seconds, 0), v.duration) AS duration,
                    (
                        src.status = 'ready'
                        AND src.playback_storage_key IS NOT NULL
                        AND TRIM(src.playback_storage_key) <> ''
                    ) AS playback_ready
                 FROM season se
                 LEFT JOIN season_translation st
                    ON st.season_id = se.id AND st.locale = ?
                 LEFT JOIN video v ON v.season_id = se.id
                 LEFT JOIN video_translation vt
                    ON vt.video_id = v.id AND vt.locale = ?
                 LEFT JOIN video_source src
                    ON src.id = v.current_source_id AND src.video_id = v.id
                 WHERE se.series_id = ?
                    AND se.is_published = 1
                 ORDER BY se.season_number, se.id, v.episode_number, v.id
                ",
                [$locale, $locale, $current['series_id']]
            );

            $seasons = [];

            foreach($rows as $row){
                $seasonId = (int)$row['season_id'];

                if(!isset($seasons[$seasonId])){
                    $seasons[$seasonId] = [
                        'id'           => $seasonId,
                        'seasonNumber' => (int)$row['season_number'],
                        'name'         => $row['season_name'],
                        'episodes'     => [],
                    ];
                }

                if($row['public_id'] === null){
                    continue;
                }

                $seasons[$seasonId]['episodes'][] = [
                    'publicId'      => $row['public_id'],
                    'episodeNumber' => (int)$row['episode_number'],
                    'title'         => $row['title'],
                    'thumbnail'     => $row['thumbnail'],
                    'duration'      => (int)$row['duration'],
                    'playbackReady' => (bool)$row['playback_ready'],
                ];
            }

            $payload['seasons'] = array_values($seasons);
        }

        return $this->reply($payload);
    }

    /**
     * Función que obtiene los detalles de una serie
     * @param int $id
     * @param Request $request
     * @param User $user
     * @return JsonResponse
     */
    public function detail(int $id, Request $request, #[CurrentUser] ?User $user): JsonResponse{
        // Verifica si la serie está visible para el usuario
        $series = $this->visible($id, $user);

        if (!$series){
            return $this->reply(['code' => 'NOT_FOUND'], $user ? 404 : 401);
        }

         // Obtiene el idioma del pedido
        $locale = $this->locales->fromRequest($request);
        // Transforma los datos de la serie
        $payload = $this->transformer->transform($series, $locale);
        // Obtiene la descripción de la serie
        $payload['description'] = $this->db->fetchOne(
            'SELECT description
             FROM series_translation
             WHERE
                series_id = ? AND
                locale = ?',
            [$id, $locale]
        ) ?: null;
        // Obtiene las etiquetas de la serie
        $payload['tags'] = array_map(fn($tag) =>
            [
                'code' => $tag->getCode(),
                'name' => $tag->getLocalizedName(
                    $locale,
                    $this->locales->getDefaultLocale()
                )
                ?? $tag->getCode()
            ],
            $series->getTags()->toArray()
        );
        // Obtiene las temporadas de la serie
        $seasons = $this->db->fetchAllAssociative(
            'SELECT
                se.id,
                se.season_number,
                se.poster,
                st.name,
                st.description,
                (
                    SELECT COUNT(*)
                    FROM video v
                    WHERE v.season_id = se.id
                ) AS episode_count
             FROM season se
             LEFT JOIN season_translation st ON st.season_id = se.id AND st.locale = ?
             WHERE
                se.series_id = ? AND
                se.is_published = 1
             ORDER BY se.season_number, se.id',
            [$locale, $id]
        );

        $seasons = array_map(
            static fn($row) => [
                'id'           => (int) $row['id'],
                'seasonNumber' => (int) $row['season_number'],
                'poster'       => $row['poster'],
                'name'         => $row['name'],
                'description'  => $row['description'],
                'episodeCount' => (int) $row['episode_count']
            ],
            $seasons
        );
        // Obtiene el episodio más reciente visto por el usuario
        $resume = $this->db->fetchAssociative(
            'SELECT
                v.public_id,
                se.id AS season_id,
                p.progress_seconds,
                p.completed
             FROM progress p
             JOIN video v ON v.id = p.video_id
             JOIN season se ON se.id = v.season_id
             WHERE
                p.user_id = ? AND
                se.series_id = ? AND
                se.is_published = 1 AND
                (
                    p.progress_seconds > 0 OR
                    p.completed = 1 OR
                    p.last_session_id IS NOT NULL
                )
             ORDER BY p.updated_at DESC, p.id DESC LIMIT 1',
            [$user->getId(), $id]
        );
        // Obtiene el primer episodio de la serie
        $first = $this->db->fetchOne(
            "SELECT v.public_id
             FROM video v
             JOIN season se ON se.id = v.season_id
             JOIN video_source src ON src.id = v.current_source_id AND src.video_id = v.id
             WHERE
                se.series_id = ? AND
                se.is_published = 1 AND
                src.status = 'ready' AND
                src.playback_storage_key IS NOT NULL AND
                TRIM(src.playback_storage_key) <> ''
             ORDER BY se.season_number, v.episode_number, v.id
             LIMIT 1",
            [$id]
        );
        // Devuelve los detalles de la serie
        return $this->reply(
            [
                'series' => $payload,
                'seasons' => $seasons,
                'seasonCount' => count($seasons),
                'episodeCount' => array_sum(array_column($seasons, 'episodeCount')),
                'resume' => $resume ?
                    [
                        'videoPublicId' => $resume['public_id'],
                        'seasonId' => (int) $resume['season_id'],
                        'positionSeconds' => (int) $resume['progress_seconds'],
                        'completed' => (bool) $resume['completed']
                    ]
                    : null,
                'firstVideoPublicId' => $first ?: null
            ]
        );
    }

    /**
     * Función que obtiene los episodios de una temporada
     * @param int $id
     * @param int $seasonId
     * @param Request $request
     * @param User $user
     * @return JsonResponse
     */
    public function episodes(int $id, int $seasonId, Request $request, #[CurrentUser] ?User $user): JsonResponse {
        // Verifica si la serie y la temporada están visibles para el usuario
        if (
            !$this->visible($id, $user) ||
            !$this->db->fetchOne(
                'SELECT id
                 FROM season
                 WHERE
                   id = ? AND
                   series_id = ? AND
                   is_published = 1',
                [$seasonId, $id]
            )
        ){
            return $this->reply(['code' => 'NOT_FOUND'], $user ? 404 : 401);
        }

        // Obtiene el idioma del pedido
        $locale = $this->locales->fromRequest($request);
        // Obtiene la página actual
        $page = max(1, $request->query->getInt('page', 1));
        // Obtiene el total de episodios
        $total = (int) $this->db->fetchOne('SELECT COUNT(*) FROM video WHERE season_id = ?', [$seasonId]);
        // Obtiene el número total de páginas
        $pages = (int) ceil($total / 8); $page = min($page, max(1, $pages));
        // Obtiene los episodios de la temporada
        $rows = $this->db->fetchAllAssociative(
            "SELECT
                v.id,
                v.public_id,
                v.episode_number,
                v.thumbnail,
                COALESCE(src.duration_seconds, v.duration) AS duration,
                vt.title,
                vt.description,
                src.id AS source_id,
                src.status,
                COALESCE(p.progress_seconds, 0) AS position_seconds,
                COALESCE(p.completed, 0) AS completed,
                (p.last_session_id IS NOT NULL) AS started
             FROM video v
             LEFT JOIN video_translation vt ON vt.video_id = v.id AND vt.locale = ?
             LEFT JOIN video_source src ON src.id = v.current_source_id AND src.video_id = v.id
             LEFT JOIN progress p ON p.video_id = v.id AND p.user_id = ?
             WHERE v.season_id = ?
             ORDER BY v.episode_number, v.id
             LIMIT 8 OFFSET ".(($page - 1) * 8),
            [$locale, $user->getId(), $seasonId]
        );
        // Mapea los episodios
        $episodes = array_map(function($row) {
            $tracks = $row['source_id'] ? $this->db->fetchAllAssociative(
                "SELECT DISTINCT type, locale
                 FROM video_track
                 WHERE
                    video_id = ? AND
                    source_id = ? AND
                    type IN ('audio', 'subtitle') AND
                    processing_status = 'ready' AND
                    playback_storage_key IS NOT NULL AND
                    locale IS NOT NULL AND
                    TRIM(locale) <> ''
                 ORDER BY type, locale",
                [$row['id'], $row['source_id']]
            ) : [];

            return
                [
                    'id'              => (int) $row['id'],
                    'publicId'        => $row['public_id'],
                    'episodeNumber'   => (int) $row['episode_number'],
                    'thumbnail'       => $row['thumbnail'],
                    'duration'        => (int) $row['duration'],
                    'title'           => $row['title'],
                    'description'     => $row['description'],
                    'playbackReady'   => $row['status'] === 'ready',
                    'positionSeconds' => (int) $row['position_seconds'],
                    'completed'       => (bool) $row['completed'],
                    'started'         => (bool) $row['started'],
                    'audioLocales'    => array_values(
                        array_column(
                            array_filter(
                                $tracks,
                                static fn($t) => $t['type'] === 'audio'
                            ),
                            'locale'
                        )
                    ),
                    'subtitleLocales' => array_values(
                        array_column(
                            array_filter(
                                $tracks,
                                static fn($t) => $t['type'] === 'subtitle'
                            ),
                            'locale'
                        )
                    )
                ];
        }, $rows);

        // Devuelve los episodios de la temporada
        return $this->reply(
            [
                'data'       => $episodes,
                'pagination' => [
                    'page'  => $page,
                    'pages' => $pages,
                    'total' => $total,
                    'limit' => 8
                ]
            ]
        );
    }
}
