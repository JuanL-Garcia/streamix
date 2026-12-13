<?php
namespace App\Tests\Api;

use App\Entity\{User, Video, Season, Tag, Series, VideoTrack, Progress, UserVideoPreference};
use App\Service\{ContentTranslationService, SeriesTagAggregatorService};
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\{KernelBrowser, Test\WebTestCase};

/**
 * Pruebas funcionales de slugs, conflictos y transacciones de temporadas.
 * Utiliza una BD de pruebas con la migración de restricciones aplicada y
 * elimina únicamente sus fixtures y el trigger temporal al terminar.
 */
final class SeasonIntegrityTest extends WebTestCase
{
    private KernelBrowser $client;
    private Connection $db;
    private string $prefix;
    private ?int $userId = null;
    private array $seriesIds = [];
    private array $tagIds = [];
    private ?string $failureTrigger = null;

    /**
     * Prepara un administrador y comprueba las restricciones requeridas.
     * @return void
     */
    protected function setUp(): void
    {
        parent::setUp();
        $this->client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->db = $em->getConnection();
        self::assertStringEndsWith('_test', (string) $this->db->fetchOne('SELECT DATABASE()'));
        self::assertSame(2, (int) $this->db->fetchOne(
            "SELECT COUNT(*) FROM information_schema.TRIGGERS
             WHERE TRIGGER_SCHEMA=DATABASE()
             AND TRIGGER_NAME IN ('season_translation_owner_bi', 'season_translation_owner_bu')"
        ), 'Aplicar Version20260926000000 a la BD de pruebas antes de ejecutar.');
        $this->prefix = 'slug-'.bin2hex(random_bytes(4));
        $user = (new User())->setEmail($this->prefix.'@example.test')->setUsername($this->prefix)
            ->setRoles(['ROLE_ADMIN'])->setInterfaceLocale('es')->setIsVerified(true)
            ->setPassword(password_hash('Slug-Test-42', PASSWORD_BCRYPT))
            ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
        $em->persist($user);
        $em->flush();
        $this->userId = $user->getId();
        $login = $this->requestJson('POST', '/api/login', [
            'email' => $this->prefix.'@example.test', 'password' => 'Slug-Test-42',
        ], 200);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$login['token']);
    }

    /**
     * Verifica slugs localizados y estables, colisiones y respuestas 409 traducidas.
     * Comprueba que los conflictos no persistan cambios parciales.
     * @return void
     */
    public function testSlugsAndLocalizedConflicts(): void
    {
        $request = fn(string $label, string $method, string $url, ?array $payload, int $status): array =>
            $this->requestJson($method, $url, $payload, $status, $label);
        $check = static function (string $label, bool $condition): void {
            self::assertTrue($condition, $label);
        };
        $a=$request('series dragon','POST','/api/series?locale=es',['title'=>$this->prefix.' Dragon Ball','translations'=>[['locale'=>'en','title'=>$this->prefix.' Dragon Ball English']]],200)['data']['id'];
        $b=$request('series house','POST','/api/series?locale=es',['title'=>$this->prefix.' Dr. House'],200)['data']['id'];
        $d=$request('series empty target','POST','/api/series?locale=es',['title'=>$this->prefix.' Destino libre'],200)['data']['id'];
        $first=$request('season dragon','POST','/api/seasons?locale=es',['seriesId'=>$a,'seasonNumber'=>1,'name'=>'Temporada 1'],200)['data'];
        $sid=$first['id'];
        $slug=$first['slug'];
        $check('dragon slug exact',$slug===$this->prefix.'-dragon-ball-temporada-1');
        $second=$request('same name another series','POST','/api/seasons?locale=es',['seriesId'=>$b,'seasonNumber'=>2,'name'=>'Temporada 1'],200)['data'];
        $check('house slug exact',$second['slug']===$this->prefix.'-dr-house-temporada-1');
        $before=$this->snapshot();
        $r=$request('duplicate number','POST','/api/seasons?locale=es',['seriesId'=>$a,'seasonNumber'=>1,'name'=>'Otro nombre'],409);
        $check('number message specific',$r['message']==='La serie ya tiene una temporada con ese número.');
        $check('number conflict unchanged',$before===$this->snapshot());
        $before=$this->snapshot();
        $r=$request('duplicate normalized name','POST','/api/seasons?locale=es',['seriesId'=>$a,'seasonNumber'=>3,'name'=>' TEMPORADA 1 '],409);
        $check('name message specific',$r['message']==='La serie ya tiene una temporada con ese nombre en el idioma indicado.');
        $check('name conflict unchanged',$before===$this->snapshot());
        $before=$this->snapshot();
        $r=$request('explicit occupied slug','POST','/api/seasons?locale=es',['seriesId'=>$a,'seasonNumber'=>3,'name'=>'Distinta','slug'=>$slug],409);
        $check('slug message specific',$r['message']==='El slug de la temporada ya está en uso para ese idioma.');
        $check('slug conflict unchanged',$before===$this->snapshot());
        $before=$this->snapshot();
        $r=$request('move name collision cascade1761','PATCH','/api/seasons/'.$sid.'?locale=es',['seriesId'=>$b],409);
        $check('move name message specific',$r['message']==='La serie ya tiene una temporada con ese nombre en el idioma indicado.');
        $check('move rollback',$before===$this->snapshot());
        $before=$this->snapshot();
        $r=$request('move number collision','PATCH','/api/seasons/'.$sid.'?locale=es',['seriesId'=>$b,'seasonNumber'=>2],409);
        $check('move number message',$r['message']==='La serie ya tiene una temporada con ese número.');
        $check('move number rollback',$before===$this->snapshot());
        $r=$request('new en translation','PATCH','/api/seasons/'.$sid.'?locale=en',['name'=>'Season One'],200);
        $check('localized series prefix',$r['data']['slug']===$this->prefix.'-dragon-ball-english-season-one');
        $r=$request('rename season','PATCH','/api/seasons/'.$sid.'?locale=es',['name'=>'Temporada renombrada'],200);
        $check('rename keeps slug',$r['data']['slug']===$slug);
        $request('rename series','PATCH','/api/series/'.$a.'?locale=es',['title'=>$this->prefix.' Dragon Ball Renamed'],200);
        $r=$request('show after parent rename','GET','/api/seasons/'.$sid.'?locale=es',null,200);
        $check('parent rename keeps slug',$r['data']['slug']===$slug);
        $r=$request('move allowed','PATCH','/api/seasons/'.$sid.'?locale=es',['seriesId'=>$d],200);
        $check('move keeps slug',$r['data']['slug']===$slug);
        $r=$request('new translation parent fallback','PATCH','/api/seasons/'.$sid.'?locale=fr',['name'=>'Saison une'],200);
        $check('fallback prefix',$r['data']['slug']===$this->prefix.'-destino-libre-saison-une');
        $r=$request('explicit slug change','PATCH','/api/seasons/'.$sid.'?locale=es',['slug'=>$this->prefix.'-custom-stable-slug'],200);
        $check('explicit slug honored',$r['data']['slug']===$this->prefix.'-custom-stable-slug');
        $x=$request('normalization collision first','POST','/api/seasons?locale=es',['seriesId'=>$d,'seasonNumber'=>2,'name'=>'Acción'],200)['data'];
        $y=$request('normalization collision second','POST','/api/seasons?locale=es',['seriesId'=>$d,'seasonNumber'=>3,'name'=>'Accion'],200)['data'];
        $check('suffix on normalized slug collision',(bool)preg_match('/^'.preg_quote($this->prefix, '/').'-destino-libre-accion-[a-f0-9]{8}$/',$y['slug'])&&$x['slug']!==$y['slug']);
        $long=$request('long series','POST','/api/series?locale=es',['title'=>$this->prefix.' '.str_repeat('Largo ',38)],200)['data']['id'];
        $r=$request('long season slug','POST','/api/seasons?locale=es',['seriesId'=>$long,'name'=>str_repeat('Temporada ',12)],200);
        $check('slug <=255',strlen($r['data']['slug'])<=255&&strlen($r['data']['slug'])>0);
        $request('invalid explicit slug length','PATCH','/api/seasons/'.$sid.'?locale=es',['slug'=>str_repeat('x',256)],400);
        $request('switch interface en','PATCH','/api/me/preferences',['interfaceLocale'=>'en'],200);
        $r=$request('english number conflict','POST','/api/seasons?locale=es',['seriesId'=>$b,'seasonNumber'=>2,'name'=>'Different english'],409);
        $check('english conflict message',$r['message']==='The series already has a season with that number.');
    }

    /**
     * Provoca fallos en el agregado para verificar rollback de movimiento y borrado.
     * Comprueba recuperación, etiquetas heredadas y conservación de contenido ajeno.
     * @return void
     */
    public function testMovementAndDeletionRollback(): void
    {
        $source = $this->requestJson('POST', '/api/series?locale=es', ['title' => $this->prefix.' origen'], 200)['data']['id'];
        $target = $this->requestJson('POST', '/api/series?locale=es', ['title' => $this->prefix.' destino'], 200)['data']['id'];
        $seasonId = $this->requestJson('POST', '/api/seasons?locale=es', [
            'seriesId' => $source, 'seasonNumber' => 1, 'name' => 'Principal',
        ], 200)['data']['id'];
        $sibling = $this->requestJson('POST', '/api/seasons?locale=es', [
            'seriesId' => $source, 'seasonNumber' => 2, 'name' => 'Hermana',
        ], 200)['data']['id'];

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $translations = new ContentTranslationService();
        $tags = [];
        foreach (['direct', 'inherited'] as $kind) {
            $tag = (new Tag())->setCode($this->prefix.'-'.$kind);
            $translations->applyRequest($tag, ['name' => $this->prefix.' '.$kind], 'es');
            $em->persist($tag); $em->flush();
            $this->tagIds[] = $tag->getId();
            $tags[$kind] = $tag;
        }
        foreach ([$source, $target] as $seriesId) {
            $em->find(Series::class, $seriesId)->addTag($tags['direct']);
        }
        $video = (new Video())->setSeason($em->find(Season::class, $seasonId))->setEpisodeNumber(1)
            ->setFilepath('/test/integrity.mp4')->setDuration(60)
            ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
        $video->addTag($tags['inherited']);
        $translations->applyRequest($video, ['title' => $this->prefix.' video'], 'es');
        $em->persist($video);
        $track = (new VideoTrack())->setVideo($video)->setType('audio')->setLocale('en')->setLabel('English');
        $progress = (new Progress())->setUser($em->find(User::class, $this->userId))->setVideo($video)
            ->setProgressSeconds(15)->setCompleted(false)
            ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
        $preference = (new UserVideoPreference())->setUser($em->find(User::class, $this->userId))
            ->setVideo($video)->setAudioTrack($track);
        $em->persist($track); $em->persist($progress); $em->persist($preference); $em->flush();
        $videoId = $video->getId();
        $inheritedId = $tags['inherited']->getId();
        $aggregator = new SeriesTagAggregatorService($em);
        foreach ([$source, $target] as $seriesId) {
            $aggregator->rebuildForSeries($em->find(Series::class, $seriesId));
        }

        $this->installFailureTrigger($target);
        $before = $this->snapshot();
        $this->requestJson('PATCH', '/api/seasons/'.$seasonId.'?locale=es', [
            'seriesId' => $target, 'name' => 'Nombre revertido', 'poster' => 'https://example.com/reverted.jpg',
            'translations' => [['locale' => 'en', 'name' => 'Reverted name']],
        ], 500);
        self::assertSame($before, $this->snapshot(), 'Debe revertir el movimiento y el primer agregado reconstruido.');
        $this->removeFailureTrigger();

        $this->requestJson('PATCH', '/api/seasons/'.$seasonId, ['seriesId' => $target], 200);
        self::assertSame($target, (int) $this->db->fetchOne('SELECT series_id FROM season WHERE id=?', [$seasonId]));
        self::assertSame($target, (int) $this->db->fetchOne('SELECT series_id FROM season_translation WHERE season_id=?', [$seasonId]));
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM series_tag_aggregated WHERE series_id=? AND tag_id=?', [$source, $inheritedId]));
        self::assertSame(1, (int) $this->db->fetchOne('SELECT COUNT(*) FROM series_tag_aggregated WHERE series_id=? AND tag_id=?', [$target, $inheritedId]));
        self::assertSame(1, (int) $this->db->fetchOne('SELECT COUNT(*) FROM progress WHERE video_id=?', [$videoId]));

        $this->installFailureTrigger($target);
        $before = $this->snapshot();
        $this->requestJson('DELETE', '/api/seasons/'.$seasonId, null, 500);
        self::assertSame($before, $this->snapshot(), 'Debe restaurar temporada, videos, dependencias y agregado.');
        $this->removeFailureTrigger();

        $this->requestJson('DELETE', '/api/seasons/'.$seasonId, null, 200);
        foreach (['video_translation', 'video_track', 'video_tag', 'progress', 'user_video_preference'] as $table) {
            self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM '.$table.' WHERE video_id=?', [$videoId]));
        }
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM video WHERE id=?', [$videoId]));
        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM series_tag_aggregated WHERE series_id=? AND tag_id=?', [$target, $inheritedId]));
        self::assertSame(1, (int) $this->db->fetchOne('SELECT COUNT(*) FROM series_tag_aggregated WHERE series_id=? AND tag_id=?', [$target, $tags['direct']->getId()]));
        self::assertSame(1, (int) $this->db->fetchOne('SELECT COUNT(*) FROM season WHERE id=?', [$sibling]));
        $this->requestJson('GET', '/api/seasons/'.$seasonId, null, 404);
    }

    /**
     * Envía una solicitud y comprueba el código HTTP esperado.
     * Registra las series creadas para limpiar los fixtures aunque falle una aserción.
     * @param string $method
     * @param string $url
     * @param array|null $payload
     * @param int $expected
     * @param string $label
     * @return array
     */
    private function requestJson(string $method, string $url, ?array $payload, int $expected, string $label = ''): array
    {
        if ($payload === null) {
            $this->client->request($method, $url);
        } else {
            $this->client->jsonRequest($method, $url, $payload);
        }
        $response = $this->client->getResponse();
        $data = json_decode($response->getContent(), true, 512, JSON_THROW_ON_ERROR);
        if ($method === 'POST' && parse_url($url, PHP_URL_PATH) === '/api/series' && isset($data['data']['id'])) {
            $this->seriesIds[] = $data['data']['id'];
        }
        self::assertSame($expected, $response->getStatusCode(), $label.' '.$response->getContent());
        return $data;
    }

    /**
     * Captura tablas de contenido para detectar cualquier persistencia parcial.
     * Excluye sesiones, cuya actividad cambia legítimamente durante la autenticación.
     * @return array
     */
    private function snapshot(): array
    {
        $snapshot = [];
        foreach (['series', 'season', 'video', 'series_translation', 'season_translation',
            'video_translation', 'series_tag', 'series_tag_aggregated', 'video_tag',
            'video_track', 'progress', 'user_video_preference'] as $table) {
            $rows = $this->db->fetchAllAssociative('SELECT * FROM '.$table);
            usort($rows, static fn(array $a, array $b): int => strcmp(json_encode($a), json_encode($b)));
            $snapshot[$table] = $rows;
        }
        return $snapshot;
    }

    /**
     * Instala un fallo limitado a la serie de prueba después de comprobar la BD.
     * @param int $seriesId
     * @return void
     */
    private function installFailureTrigger(int $seriesId): void
    {
        self::assertStringEndsWith('_test', (string) $this->db->fetchOne('SELECT DATABASE()'));
        $this->failureTrigger = 'season_failure_'.bin2hex(random_bytes(6));
        $this->db->executeStatement(
            'CREATE TRIGGER '.$this->failureTrigger.' BEFORE INSERT ON series_tag_aggregated FOR EACH ROW
             BEGIN IF NEW.series_id = '.$seriesId." THEN
             SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Controlled season regression failure';
             END IF; END"
        );
    }

    /**
     * Retira únicamente el trigger temporal de esta prueba si llegó a crearse.
     * @return void
     */
    private function removeFailureTrigger(): void
    {
        if ($this->failureTrigger !== null) {
            $this->db->executeStatement('DROP TRIGGER IF EXISTS '.$this->failureTrigger);
            $this->failureTrigger = null;
        }
    }

    /**
     * Limpia datos propios incluso tras un rollback que haya cerrado el EntityManager.
     * @return void
     */
    protected function tearDown(): void
    {
        try {
            if (isset($this->db)) {
                $this->removeFailureTrigger();
                foreach ($this->seriesIds as $id) {
                    $videos = $this->db->fetchFirstColumn('SELECT v.id FROM video v JOIN season s ON s.id=v.season_id WHERE s.series_id=?', [$id]);
                    foreach ($videos as $videoId) {
                        $this->db->executeStatement('DELETE FROM progress WHERE video_id=?', [$videoId]);
                        $this->db->executeStatement('DELETE FROM video WHERE id=?', [$videoId]);
                    }
                    $this->db->executeStatement('DELETE FROM season WHERE series_id=?', [$id]);
                    $this->db->executeStatement('DELETE FROM series WHERE id=?', [$id]);
                }
                foreach ($this->tagIds as $id) {
                    $this->db->executeStatement('DELETE FROM tag WHERE id=?', [$id]);
                }
                if ($this->userId !== null) {
                    $this->db->executeStatement('DELETE FROM user_session WHERE user_id=?', [$this->userId]);
                    $this->db->executeStatement('DELETE FROM user WHERE id=?', [$this->userId]);
                }
            }
        } finally {
            parent::tearDown();
        }
    }
}
