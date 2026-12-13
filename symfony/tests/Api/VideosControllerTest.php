<?php

namespace App\Tests\Api;

use App\Entity\{User, Video, Series, Tag, VideoTrack, Progress, UserVideoPreference};
use App\Service\{ContentTranslationService, SeriesTagAggregatorService};
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\{KernelBrowser, Test\WebTestCase};

/** Regresiones API/MySQL. Requiere esquema actual y una BD aislada terminada en _test. */
final class VideosControllerTest extends WebTestCase
{
    private KernelBrowser $client;
    private Connection $db;
    private string $prefix;
    private array $seriesIds = [];
    private array $userIds = [];
    private array $tagIds = [];
    private ?string $failureTrigger = null;

    /** Comprueba aislamiento antes de crear fixtures propios. */
    protected function setUp(): void
    {
        parent::setUp();
        $this->client = static::createClient();
        $this->db = static::getContainer()->get('doctrine')->getConnection();
        self::assertStringEndsWith('_test', (string) $this->db->fetchOne('SELECT DATABASE()'));
        $indexes = $this->db->createSchemaManager()->listTableIndexes('video');
        self::assertArrayHasKey('uniq_video_public_id', $indexes);
        self::assertArrayHasKey('uniq_video_season_episode', $indexes);
        $this->prefix = 'videos-'.bin2hex(random_bytes(6));
        $this->authenticate($this->createUser('admin', ['ROLE_ADMIN']));
    }

    /** Valida roles, visibilidad, UUID, filtros, orden y parámetros inválidos. */
    public function testReadPermissionsAndPagination(): void
    {
        $a = $this->series('Published', true);
        $b = $this->series('Hidden');
        $s1 = $this->season($a, 1, true);
        $s2 = $this->season($a, 2);
        $s3 = $this->season($b, 1, true);
        $videos = [$this->video($s1, 2), $this->video($s1, 1), $this->video($s2), $this->video($s3)];
        $v = $videos[0];
        self::assertMatchesRegularExpression('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D', $v['publicId']);
        $before = $this->snapshot();
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        foreach ([['GET', '/api/videos', null], ['GET', '/api/videos/'.$v['id'], null],
            ['GET', '/api/videos/public/'.$v['publicId'], null], ['POST', '/api/videos', []],
            ['PATCH', '/api/videos/'.$v['id'], []], ['DELETE', '/api/videos/'.$v['id'], null]] as [$method, $url, $body]) {
            $this->request($method, $url, $body, 401);
        }
        self::assertSame($before, $this->snapshot());
        $this->authenticate($this->createUser('regular', ['ROLE_USER']));
        // Filtrar fixtures propios: otras clases de la suite pueden conservar sus datos.
        $r = $this->request('GET', '/api/videos?seasonId='.$s1);
        self::assertSame([$videos[1]['id'], $v['id']], array_column($r['data'], 'id'));
        foreach ([$s2, $s3] as $season) {
            $r = $this->request('GET', '/api/videos?seasonId='.$season);
            self::assertSame([], $r['data']);
            self::assertSame(0, $r['pagination']['total']);
        }
        foreach ($videos as $i => $video) {
            $status = $i < 2 ? 200 : 404;
            $this->request('GET', '/api/videos/'.$video['id'], null, $status);
            $this->request('GET', '/api/videos/public/'.$video['publicId'], null, $status);
        }
        foreach (['POST', 'PATCH', 'DELETE'] as $method) {
            $this->request($method, '/api/videos'.($method === 'POST' ? '' : '/'.$v['id']), $method === 'DELETE' ? null : [], 403);
        }
        self::assertSame($before, $this->snapshot());
        foreach (['admin' => 'ROLE_ADMIN', 'super' => 'ROLE_SUPER_USER'] as $label => $role) {
            $this->authenticate($this->createUser($label.'-read', [$role]));
            foreach ([$videos[2], $videos[3]] as $hidden) {
                $this->request('GET', '/api/videos/'.$hidden['id']);
                $this->request('GET', '/api/videos/public/'.$hidden['publicId']);
            }
        }
        $r = $this->request('GET', '/api/videos?seasonId='.$s1.'&page=2&limit=1');
        self::assertSame([$v['id']], array_column($r['data'], 'id'));
        self::assertSame(['page' => 2, 'limit' => 1, 'total' => 2, 'pages' => 2], $r['pagination']);
        $r = $this->request('GET', '/api/videos?seasonId='.$s1.'&page=3&limit=1');
        self::assertSame([], $r['data']);
        foreach (['seasonId=abc', 'seasonId=0', 'page=0', 'limit=-1', 'page=1.5', 'limit[]=1', 'seasonId=', 'page=999999999999999999999999'] as $query) {
            $this->request('GET', '/api/videos?'.$query, null, 400);
        }
        $r = $this->request('GET', '/api/videos/public/'.strtoupper($v['publicId']).'?locale=en');
        self::assertSame($v['id'], $r['data']['id']);
        self::assertSame('English episode', $r['data']['title']);
        $this->request('GET', '/api/videos/public/not-a-uuid', null, 404);
        $this->request('GET', '/api/videos/public/00000000-0000-4000-8000-000000000000', null, 404);
        $this->request('GET', '/api/videos/2147483647', null, 404);
    }

    /** Cubre slugs localizados, colisiones, longitud, estabilidad y conflictos sin cambios parciales. */
    public function testSlugsAndLocalizedConflicts(): void
    {
        $a = $this->series('Dr. House');
        $s1 = $this->season($a);
        $v = $this->video($s1);
        $base = $this->prefix.'-Dr-House-1-1';
        self::assertSame($base.'-es', $v['slug']);
        $r = $this->request('GET', '/api/videos/public/'.$v['publicId'].'?locale=en');
        self::assertSame($base.'-en', $r['data']['slug']);
        self::assertSame([$base.'-en', $base.'-es'], $this->db->fetchFirstColumn('SELECT slug FROM video_translation WHERE video_id=? ORDER BY locale', [$v['id']]));
        $b = $this->series('Dr House');
        $s2 = $this->season($b);
        $collision = $this->video($s2);
        self::assertSame($base.'-es-'.$collision['publicId'], $collision['slug']);
        $r = $this->request('GET', '/api/videos/public/'.$collision['publicId'].'?locale=en');
        self::assertSame($base.'-en-'.$collision['publicId'], $r['data']['slug']);
        $this->rejectUnchanged('POST', '/api/videos', $this->payload($s1, 2) + ['slug' => $v['slug']], 409, 'El slug del video ya está en uso para ese idioma.');
        $this->rejectUnchanged('PATCH', '/api/videos/'.$collision['id'], ['seasonId' => $s1, 'episodeNumber' => 3, 'slug' => $v['slug']], 409, 'El slug del video ya está en uso para ese idioma.');
        $this->request('PATCH', '/api/me/preferences', ['interfaceLocale' => 'en']);
        $this->rejectUnchanged('PATCH', '/api/videos/'.$collision['id'].'?locale=es', ['slug' => $v['slug']], 409, 'The video slug is already in use for that language.');
        $this->request('PATCH', '/api/me/preferences', ['interfaceLocale' => 'es']);
        $this->request('PATCH', '/api/series/'.$a, ['title' => $this->prefix.' Renamed']);
        $r = $this->request('PATCH', '/api/videos/'.$v['id'], ['title' => 'Renamed', 'seasonId' => $s2, 'episodeNumber' => 7]);
        self::assertSame($v['slug'], $r['data']['slug']);
        self::assertSame($v['publicId'], $r['data']['publicId']);
        $r = $this->request('PATCH', '/api/videos/'.$v['id'].'?locale=fr', ['title' => 'Episode francais']);
        self::assertSame($this->prefix.'-Dr-House-1-7-fr', $r['data']['slug']);
        $this->request('PATCH', '/api/series/'.$b.'?locale=en', ['title' => $this->prefix.' English House']);
        $r = $this->request('PATCH', '/api/videos/'.$v['id'].'?locale=en-GB', ['title' => 'Regional title']);
        self::assertSame($this->prefix.'-English-House-1-7-en-gb', $r['data']['slug']);
        $r = $this->request('PATCH', '/api/videos/'.$v['id'], ['slug' => $this->prefix.'-custom']);
        self::assertSame($this->prefix.'-custom', $r['data']['slug']);
        $this->rejectUnchanged('PATCH', '/api/videos/'.$v['id'], ['slug' => str_repeat('x', 256)], 400);
        $this->rejectUnchanged('PATCH', '/api/videos/'.$v['id'], ['translations' => [['locale' => 'en', 'title' => 'One'], ['locale' => 'EN', 'title' => 'Two']]], 400);
        $long = str_repeat('A', 225);
        $l1 = $this->series($long, false, ['slug' => $this->prefix.'-long-one']);
        $l2 = $this->series($long, false, ['slug' => $this->prefix.'-long-two']);
        $first = $this->video($this->season($l1));
        $second = $this->video($this->season($l2));
        self::assertLessThanOrEqual(255, strlen($first['slug']));
        self::assertSame(255, strlen($second['slug']));
        self::assertStringEndsWith('-1-1-es-'.$second['publicId'], $second['slug']);
    }

    /** Valida unicidad por temporada, PATCH parcial y rutas vacías. */
    public function testEpisodeUniquenessAndFilepathValidation(): void
    {
        $a = $this->series('Numbers');
        $s1 = $this->season($a);
        $s2 = $this->season($a, 2);
        $v = $this->video($s1);
        $other = $this->video($s1, 2);
        $this->video($s2);
        $message = 'La temporada ya tiene un video con ese número de episodio.';
        $this->rejectUnchanged('POST', '/api/videos', $this->payload($s1), 409, $message);
        $this->rejectUnchanged('PATCH', '/api/videos/'.$other['id'], ['episodeNumber' => 1, 'title' => 'Reverted'], 409, $message);
        $this->rejectUnchanged('PATCH', '/api/videos/'.$v['id'], ['seasonId' => $s2, 'translations' => [['locale' => 'fr', 'title' => 'Reverted']]], 409, $message);
        $this->request('PATCH', '/api/videos/'.$v['id'], ['seasonId' => $s1, 'episodeNumber' => 1]);
        $r = $this->request('PATCH', '/api/videos/'.$v['id'], ['seasonId' => $s2, 'episodeNumber' => 3]);
        self::assertSame($s2, $r['data']['seasonId']);
        self::assertSame(3, $r['data']['episodeNumber']);
        $this->request('PATCH', '/api/me/preferences', ['interfaceLocale' => 'en']);
        $this->rejectUnchanged('POST', '/api/videos', $this->payload($s2), 409, 'The season already has a video with that episode number.');
        foreach (['', '   ', "\t\r\n", str_repeat('x', 501)] as $path) {
            $this->rejectUnchanged('POST', '/api/videos', array_replace($this->payload($s1, 8), ['filepath' => $path]), 400);
            $this->rejectUnchanged('PATCH', '/api/videos/'.$v['id'], ['filepath' => $path], 400);
        }
        $payload = $this->payload($s1, 8);
        unset($payload['filepath']);
        $this->rejectUnchanged('POST', '/api/videos', $payload, 400);
        $this->rejectUnchanged('POST', '/api/videos', $payload + ['filepath' => null], 400);
        foreach ([[], ['filepath' => null]] as $patch) {
            // An empty JSON object is represented by an unrelated valid field here.
            $r = $this->request('PATCH', '/api/videos/'.$v['id'], $patch + ['duration' => 120]);
            self::assertSame('/test/video.m3u8', $r['data']['filepath']);
        }
        $this->rejectUnchanged('PATCH', '/api/videos/'.$v['id'], ['seasonId' => 2147483647], 404);
    }

    /** Prueba movimiento y borrado con dependencias, reconstrucción y fallos controlados. */
    public function testMovementDeletionAndRollback(): void
    {
        $a = $this->series('Source');
        $b = $this->series('Target');
        $s1 = $this->season($a);
        $s2 = $this->season($a, 2);
        $s3 = $this->season($b);
        $v = $this->video($s1);
        $other = $this->video($s1, 2);
        $em = static::getContainer()->get('doctrine')->getManager();
        $video = $em->find(Video::class, $v['id']);
        $sibling = $em->find(Video::class, $other['id']);
        $translations = new ContentTranslationService();
        foreach (['direct', 'exclusive', 'shared'] as $key) {
            $tag = (new Tag())->setCode($this->prefix.'-'.$key);
            $translations->applyRequest($tag, ['name' => $this->prefix.' '.$key], 'es');
            $em->persist($tag);
            $tags[$key] = $tag;
        }
        foreach ([$a, $b] as $id) $em->find(Series::class, $id)->addTag($tags['direct']);
        $video->addTag($tags['exclusive'])->addTag($tags['shared']);
        $sibling->addTag($tags['shared']);
        $track = (new VideoTrack())->setVideo($video)->setType('audio')->setLocale('en')->setLabel('English');
        $progress = (new Progress())->setVideo($video)->setUser($em->find(User::class, $this->userIds[0]))
            ->setProgressSeconds(30)->setCompleted(false)->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
        $preference = (new UserVideoPreference())->setVideo($video)->setUser($em->find(User::class, $this->userIds[0]))->setAudioTrack($track);
        $em->persist($track); $em->persist($progress); $em->persist($preference); $em->flush();
        foreach ($tags as $key => $tag) $ids[$key] = $this->tagIds[] = $tag->getId();
        $aggregator = new SeriesTagAggregatorService($em);
        foreach ([$a, $b] as $id) $aggregator->rebuildForSeries($em->find(Series::class, $id));
        $this->installFailure($b);
        $this->rejectUnchanged('PATCH', '/api/videos/'.$v['id'], ['seasonId' => $s3, 'title' => 'Reverted', 'filepath' => '/reverted', 'translations' => [['locale' => 'fr', 'title' => 'Reverted']]], 500);
        $this->removeFailure();
        $before = $this->snapshot();
        $r = $this->request('PATCH', '/api/videos/'.$v['id'], ['seasonId' => $s3]);
        self::assertSame($v['publicId'], $r['data']['publicId']);
        self::assertSame($v['slug'], $r['data']['slug']);
        $this->assertTags($a, [$ids['direct'], $ids['shared']]);
        $this->assertTags($b, array_values($ids));
        $after = $this->snapshot();
        foreach (['video_translation', 'video_track', 'progress', 'user_video_preference', 'video_tag'] as $table) self::assertSame($before[$table], $after[$table]);
        $this->request('PATCH', '/api/videos/'.$v['id'], ['seasonId' => $s1]);
        $this->assertTags($a, array_values($ids));
        $this->assertTags($b, [$ids['direct']]);
        $this->installFailure($a);
        $this->request('PATCH', '/api/videos/'.$v['id'], ['seasonId' => $s2]);
        $this->request('PATCH', '/api/videos/'.$v['id'], ['description' => 'Metadata only']);
        $this->assertTags($a, array_values($ids));
        foreach (['video_translation', 'video_track', 'progress', 'user_video_preference', 'video_tag'] as $table) self::assertGreaterThan(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM '.$table.' WHERE video_id=?', [$v['id']]));
        $this->rejectUnchanged('DELETE', '/api/videos/'.$v['id'], null, 500);
        $this->removeFailure();
        $before = $this->snapshot();
        $this->request('DELETE', '/api/videos/'.$v['id']);
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM video WHERE id=?', [$v['id']]));
        foreach (['video_translation', 'video_track', 'progress', 'user_video_preference', 'video_tag'] as $table) self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM '.$table.' WHERE video_id=?', [$v['id']]));
        $this->assertTags($a, [$ids['direct'], $ids['shared']]);
        $after = $this->snapshot();
        foreach (['tag', 'series', 'season', 'series_tag'] as $table) self::assertSame($before[$table], $after[$table]);
        self::assertSame(array_values(array_filter($before['video'], fn(array $row): bool => (int) $row['id'] !== $v['id'])), $after['video']);
        $this->request('GET', '/api/videos/'.$v['id'], null, 404);
        $this->request('GET', '/api/videos/public/'.$v['publicId'], null, 404);
        $this->request('DELETE', '/api/videos/'.$v['id'], null, 404);
    }

    public function testIntroCreditsCreationEditingValidationAndClearing(): void
    {
        $season = $this->season($this->series('Markers'));
        $payload = $this->payload($season, 1);
        $payload['duration'] = 600;
        $payload += ['introStart' => 0, 'introEnd' => 60, 'creditsStart' => 540, 'creditsEnd' => 600];
        $created = $this->request('POST', '/api/videos', $payload)['data'];
        self::assertSame(0, $created['introStart']);
        self::assertSame(60, $created['introEnd']);
        self::assertSame(540, $created['creditsStart']);
        self::assertSame(600, $created['creditsEnd']);
        self::assertFalse($created['playbackReady']);
        $url = '/api/videos/'.$created['id'];
        $edited = $this->request('PATCH', $url, ['description' => 'Updated'])['data'];
        self::assertSame(60, $edited['introEnd']);
        foreach ([['introEnd' => 0], ['introStart' => -1], ['creditsEnd' => 601],
            ['introStart' => null], ['creditsStart' => 20], ['duration' => 500]] as $invalid) {
            $this->request('PATCH', $url, $invalid, isset($invalid['introStart']) && $invalid['introStart'] < 0 ? 400 : 422);
            self::assertSame(60, $this->request('GET', $url)['data']['introEnd']);
        }
        $cleared = $this->request('PATCH', $url, ['introStart' => null, 'introEnd' => null,
            'creditsStart' => null, 'creditsEnd' => null])['data'];
        self::assertNull($cleared['introStart']);
        self::assertNull($cleared['creditsEnd']);
    }

    /** Crea usuarios propios, incluso después de que una excepción cierre el EntityManager anterior. */
    private function createUser(string $name, array $roles): string
    {
        $em = static::getContainer()->get('doctrine')->getManager();
        $email = $this->prefix.'-'.$name.'@example.test';
        $user = (new User())->setEmail($email)->setUsername($this->prefix.'-'.$name)->setRoles($roles)
            ->setInterfaceLocale('es')->setIsVerified(true)->setPassword(password_hash('Videos-Test-42', PASSWORD_BCRYPT))
            ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
        $em->persist($user); $em->flush();
        $this->userIds[] = $user->getId();
        return $email;
    }

    /** Inicia sesión con JWT real. */
    private function authenticate(string $email): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        $r = $this->request('POST', '/api/login', ['email' => $email, 'password' => 'Videos-Test-42']);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$r['token']);
    }

    /** Envía solicitudes y registra IDs para limpiar solo los fixtures propios. */
    private function request(string $method, string $url, ?array $body = null, int $status = 200): array
    {
        if ($body === null) $this->client->request($method, $url);
        else $this->client->jsonRequest($method, $url, $body);
        $response = $this->client->getResponse();
        $data = json_decode($response->getContent(), true, 512, JSON_THROW_ON_ERROR);
        if ($method === 'POST' && parse_url($url, PHP_URL_PATH) === '/api/series' && isset($data['data']['id'])) $this->seriesIds[] = $data['data']['id'];
        self::assertSame($status, $response->getStatusCode(), $method.' '.$url.' '.$response->getContent());
        return $data;
    }

    /** Crea una serie con título y slug aislados de otros tests. */
    private function series(string $title, bool $published = false, array $extra = []): int
    {
        return $this->request('POST', '/api/series?locale=es', array_replace([
            'title' => $this->prefix.' '.$title, 'slug' => $this->prefix.'-series-'.count($this->seriesIds), 'isPublished' => $published,
        ], $extra))['data']['id'];
    }

    /** Crea una temporada en la serie indicada. */
    private function season(int $series, int $number = 1, bool $published = false): int
    {
        return $this->request('POST', '/api/seasons?locale=es', ['seriesId' => $series, 'seasonNumber' => $number, 'name' => 'Season '.$number, 'isPublished' => $published])['data']['id'];
    }

    /** Payload mínimo con traducción inglesa para comprobar localización. */
    private function payload(int $season, int $number = 1): array
    {
        return ['seasonId' => $season, 'episodeNumber' => $number, 'title' => 'Episode', 'filepath' => '/test/video.m3u8', 'duration' => 120, 'translations' => [['locale' => 'en', 'title' => 'English episode']]];
    }

    /** Crea un video por la API real. */
    private function video(int $season, int $number = 1): array
    {
        return $this->request('POST', '/api/videos?locale=es', $this->payload($season, $number))['data'];
    }

    /** Comprueba que un rechazo no cambia contenido ni relaciones. */
    private function rejectUnchanged(string $method, string $url, ?array $body, int $status, ?string $message = null): void
    {
        $before = $this->snapshot();
        $r = $this->request($method, $url, $body, $status);
        if ($message !== null) self::assertSame($message, $r['message']);
        self::assertSame($before, $this->snapshot());
    }

    /** Compara contenido; excluye sesiones, que cambian legítimamente con cada petición. */
    private function snapshot(): array
    {
        $snapshot = [];
        foreach (['series', 'season', 'video', 'series_translation', 'season_translation', 'video_translation', 'series_tag', 'series_tag_aggregated', 'video_tag', 'video_track', 'progress', 'user_video_preference', 'tag'] as $table) {
            $rows = $this->db->fetchAllAssociative('SELECT * FROM '.$table);
            usort($rows, static fn(array $a, array $b): int => strcmp(json_encode($a), json_encode($b)));
            $snapshot[$table] = $rows;
        }
        return $snapshot;
    }

    /** Comprueba el conjunto exacto de etiquetas de una serie. */
    private function assertTags(int $series, array $ids): void
    {
        sort($ids);
        self::assertSame($ids, array_map('intval', $this->db->fetchFirstColumn('SELECT tag_id FROM series_tag_aggregated WHERE series_id=? ORDER BY tag_id', [$series])));
    }

    /** Provoca un fallo real después del flush, limitado a una serie de prueba. */
    private function installFailure(int $series): void
    {
        self::assertStringEndsWith('_test', (string) $this->db->fetchOne('SELECT DATABASE()'));
        $this->failureTrigger = 'video_failure_'.bin2hex(random_bytes(6));
        $this->db->executeStatement('CREATE TRIGGER '.$this->failureTrigger.' BEFORE INSERT ON series_tag_aggregated FOR EACH ROW BEGIN IF NEW.series_id = '.$series." THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Controlled video regression failure'; END IF; END");
    }

    /** Retira el trigger propio aun cuando haya fallado la petición. */
    private function removeFailure(): void
    {
        if ($this->failureTrigger !== null) {
            $this->db->executeStatement('DROP TRIGGER IF EXISTS '.$this->failureTrigger);
            $this->failureTrigger = null;
        }
    }

    /** Limpia fixtures por DBAL aun si Doctrine cerró el EntityManager tras un rollback. */
    protected function tearDown(): void
    {
        try {
            if (isset($this->db)) {
                $this->removeFailure();
                foreach ($this->seriesIds as $series) {
                    $videos = $this->db->fetchFirstColumn('SELECT v.id FROM video v JOIN season s ON s.id=v.season_id WHERE s.series_id=?', [$series]);
                    foreach ($videos as $video) {
                        $this->db->executeStatement('DELETE FROM progress WHERE video_id=?', [$video]);
                        $this->db->executeStatement('DELETE FROM video WHERE id=?', [$video]);
                    }
                    $this->db->executeStatement('DELETE FROM season WHERE series_id=?', [$series]);
                    $this->db->executeStatement('DELETE FROM series WHERE id=?', [$series]);
                }
                foreach ($this->tagIds as $tag) $this->db->executeStatement('DELETE FROM tag WHERE id=?', [$tag]);
                foreach ($this->userIds as $user) {
                    $this->db->executeStatement('DELETE FROM user_session WHERE user_id=?', [$user]);
                    $this->db->executeStatement('DELETE FROM user WHERE id=?', [$user]);
                }
            }
        } finally {
            parent::tearDown();
        }
    }
}
