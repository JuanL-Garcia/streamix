<?php
namespace App\Tests\Api;

use App\Entity\{Series, Season, Video, User, VideoTrack, Progress, UserVideoPreference};
use App\Service\ContentTranslationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Prueba funcional de vista previa de temporadas, confirmación localizada y eliminación en cascada.
 * Utiliza fixtures propios en una BD de pruebas y comprueba que la consulta no modifica contenido.
 */
final class SeasonDeletionPreviewTest extends WebTestCase
{
    /**
     * Verifica roles, conteos 0/1/3, mensajes es/en, fallback y ausencia de escrituras en la vista previa.
     * Comprueba el rechazo de posters largos y la cascada de videos, pistas, progreso y preferencias.
     * Limpia los fixtures en finally incluso si una aserción falla.
     * @return void
     */
    public function testPreviewPermissionsTranslationsAndCascade(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        self::assertStringEndsWith('_test', $db->getDatabase());
        $prefix = 'season_preview_'.bin2hex(random_bytes(5));
        $users = []; $seriesIds = []; $seasonIds = []; $videoIds = [];
        $translations = new ContentTranslationService();
        try {
            foreach (['admin' => 'ROLE_ADMIN', 'user' => 'ROLE_USER', 'super' => 'ROLE_SUPER_USER'] as $name => $role) {
                $user = (new User())->setEmail($prefix.$name.'@example.test')
                    ->setUsername($prefix.$name)->setRoles([$role])->setInterfaceLocale('en')
                    ->setIsVerified(true)->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable())
                    ->setPassword(password_hash('Season-Preview-42', PASSWORD_BCRYPT));
                $em->persist($user); $em->flush(); $users[$name] = $user->getId();
            }
            $series = (new Series())->setAgeRating(13)->setIsPublished(false);
            // Parent deliberately only in Spanish: fallback is independent for both names.
            $translations->applyRequest($series, ['title' => $prefix.' serie'], 'es');
            $em->persist($series); $em->flush(); $seriesIds[] = $series->getId();
            foreach ([0, 1, 3] as $index => $count) {
                $season = (new Season())->setSeries($series)->setSeasonNumber($index + 1)
                    ->setIsPublished(false)->setPoster('https://example.com/poster.jpg');
                $translations->applyRequest($season, [
                    'name' => $prefix.' temporada '.$index,
                    'translations' => [['locale' => 'en', 'name' => $prefix.' season '.$index]],
                ], 'es');
                $em->persist($season); $em->flush(); $seasonIds[] = $season->getId();
                for ($i = 0; $i < $count; $i++) {
                    $video = (new Video())->setSeason($season)->setEpisodeNumber($i + 1)
                        ->setFilepath('/test/season-preview.mp4')->setDuration(60)
                        ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
                    $translations->applyRequest($video, ['title' => $prefix.' video '.$index.' '.$i], 'es');
                    $em->persist($video); $em->flush(); $videoIds[$index][] = $video->getId();
                    $track = (new VideoTrack())->setVideo($video)->setType('audio')->setLocale('en')->setLabel('English');
                    $progress = (new Progress())->setUser($em->find(User::class, $users['user']))
                        ->setVideo($video)->setProgressSeconds(10)->setCompleted(false)
                        ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
                    $preference = (new UserVideoPreference())->setUser($em->find(User::class, $users['user']))
                        ->setVideo($video)->setAudioTrack($track);
                    $em->persist($track); $em->persist($progress); $em->persist($preference); $em->flush();
                }
            }
            $snapshot = [];
            foreach (['series', 'season', 'video', 'series_translation', 'season_translation', 'video_translation', 'video_track', 'progress', 'user_video_preference'] as $table) {
                $snapshot[$table] = $db->fetchAllAssociative('SELECT * FROM '.$table.' ORDER BY id');
            }
            $url = '/api/seasons/'.$seasonIds[2].'/deletion-preview';
            $client->request('GET', $url); self::assertResponseStatusCodeSame(401);
            $tokens = [];
            foreach (array_keys($users) as $role) {
                $client->jsonRequest('POST', '/api/login', ['email' => $prefix.$role.'@example.test', 'password' => 'Season-Preview-42']);
                self::assertResponseStatusCodeSame(200);
                $tokens[$role] = json_decode($client->getResponse()->getContent(), true)['token'];
            }
            $client->request('GET', $url, server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens['user']]);
            self::assertResponseStatusCodeSame(403);
            $client->request('GET', $url, server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens['super']]);
            self::assertResponseStatusCodeSame(200);
            $client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$tokens['admin']);
            foreach ([0, 1, 3] as $index => $count) {
                foreach (['es', 'en'] as $locale) {
                    $client->request('GET', '/api/seasons/'.$seasonIds[$index].'/deletion-preview?locale='.$locale.'&limit=1');
                    self::assertResponseStatusCodeSame(200);
                    $data = json_decode($client->getResponse()->getContent(), true)['data'];
                    self::assertSame($seasonIds[$index], $data['id']);
                    self::assertSame($seriesIds[0], $data['seriesId']);
                    self::assertSame($count, $data['videoCount']);
                    self::assertSame($locale, $data['locale']);
                    self::assertSame($locale, $data['resolvedLocale']);
                    self::assertSame('es', $data['seriesResolvedLocale']);
                    self::assertStringContainsString($data['name'], $data['confirmationMessage']);
                    self::assertStringContainsString($data['seriesTitle'], $data['confirmationMessage']);
                    self::assertStringContainsString($count.($count === 1 ? ' video' : ' videos'), $data['confirmationMessage']);
                    self::assertStringContainsString($locale === 'es' ? 'Esta acción no se puede deshacer.' : 'This action cannot be undone.', $data['confirmationMessage']);
                    self::assertStringContainsString($locale === 'es' ? '¿Estás seguro' : 'Are you sure', $data['confirmationMessage']);
                    self::assertStringContainsString('no-store', $client->getResponse()->headers->get('Cache-Control'));
                }
            }
            $client->request('GET', $url);
            self::assertResponseStatusCodeSame(200);
            self::assertSame('en', json_decode($client->getResponse()->getContent(), true)['data']['locale']);
            $client->request('GET', $url.'?locale=en-US');
            self::assertResponseStatusCodeSame(200);
            $data = json_decode($client->getResponse()->getContent(), true)['data'];
            self::assertSame('en', $data['resolvedLocale']);
            self::assertStringContainsString('Are you sure', $data['confirmationMessage']);
            $client->request('GET', $url.'?locale=invalid!');
            self::assertResponseStatusCodeSame(400);
            $missing = (int) $db->fetchOne('SELECT MAX(id) FROM season') + 100000;
            $client->request('GET', '/api/seasons/'.$missing.'/deletion-preview');
            self::assertResponseStatusCodeSame(404);
            $client->jsonRequest('PATCH', '/api/seasons/'.$seasonIds[2], ['poster' => 'https://example.com/'.str_repeat('x', 501)]);
            self::assertResponseStatusCodeSame(400);
            foreach ($snapshot as $table => $rows) {
                self::assertSame($rows, $db->fetchAllAssociative('SELECT * FROM '.$table.' ORDER BY id'), 'Preview/invalid PATCH must not modify '.$table);
            }
            $client->request('DELETE', '/api/seasons/'.$seasonIds[2]);
            self::assertResponseStatusCodeSame(200);
            foreach ($videoIds[2] as $videoId) {
                foreach (['video_translation', 'video_track', 'progress', 'user_video_preference', 'video_tag'] as $table) {
                    self::assertSame(0, (int) $db->fetchOne('SELECT COUNT(*) FROM '.$table.' WHERE video_id=?', [$videoId]));
                }
                self::assertSame(0, (int) $db->fetchOne('SELECT COUNT(*) FROM video WHERE id=?', [$videoId]));
            }
            self::assertSame(0, (int) $db->fetchOne('SELECT COUNT(*) FROM season_translation WHERE season_id=?', [$seasonIds[2]]));
            self::assertSame(1, (int) $db->fetchOne('SELECT COUNT(*) FROM series WHERE id=?', [$seriesIds[0]]));
            self::assertSame(2, (int) $db->fetchOne('SELECT COUNT(*) FROM season WHERE series_id=?', [$seriesIds[0]]));
            self::assertSame(1, (int) $db->fetchOne('SELECT COUNT(*) FROM user WHERE id=?', [$users['user']]));
            self::assertSame(1, (int) $db->fetchOne('SELECT COUNT(*) FROM video WHERE id=?', [$videoIds[1][0]]));
            $client->request('GET', $url); self::assertResponseStatusCodeSame(404);
        } finally {
            foreach ($seriesIds as $id) {
                $remaining = $db->fetchFirstColumn('SELECT v.id FROM video v JOIN season s ON s.id=v.season_id WHERE s.series_id=?', [$id]);
                foreach ($remaining as $videoId) {
                    $db->executeStatement('DELETE FROM progress WHERE video_id=?', [$videoId]);
                    $db->executeStatement('DELETE FROM video WHERE id=?', [$videoId]);
                }
                $db->executeStatement('DELETE FROM season WHERE series_id=?', [$id]);
                $db->executeStatement('DELETE FROM series WHERE id=?', [$id]);
            }
            foreach ($users as $id) {
                $db->executeStatement('DELETE FROM user_session WHERE user_id=?', [$id]);
                $db->executeStatement('DELETE FROM user WHERE id=?', [$id]);
            }
        }
    }
}
