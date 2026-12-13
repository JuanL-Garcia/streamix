<?php
namespace App\Tests\Api;

use App\Entity\{Series, Season, Video, User};
use App\Service\ContentTranslationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class SeriesDeletionPreviewTest extends WebTestCase
{
    public function testPermissionsCountsAndLocalizedConfirmation(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        self::assertStringEndsWith('_test', $db->getDatabase());
        $prefix = 'preview_'.bin2hex(random_bytes(5));
        $users = []; $seriesIds = [];
        $translations = new ContentTranslationService();
        try {
            foreach (['admin' => 'ROLE_ADMIN', 'user' => 'ROLE_USER', 'super' => 'ROLE_SUPER_USER'] as $name => $role) {
                $user = (new User())->setEmail($prefix.'_'.$name.'@example.test')
                    ->setUsername($prefix.'_'.$name)->setRoles([$role])->setInterfaceLocale('en')
                    ->setIsVerified(true)->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable())
                    ->setPassword(password_hash('Preview-Test-42', PASSWORD_BCRYPT));
                $em->persist($user); $em->flush(); $users[] = $user->getId();
            }
            foreach ([[], [1], [2, 1, 0]] as $index => $videoCounts) {
                $series = (new Series())->setAgeRating(13)->setIsPublished(false)->setPoster(null);
                $translations->applyRequest($series, ['title' => $prefix.' español '.$index, 'translations' => [['locale' => 'en', 'title' => $prefix.' English '.$index]]], 'es');
                $em->persist($series); $em->flush(); $seriesIds[] = $series->getId();
                foreach ($videoCounts as $number => $count) {
                    $season = (new Season())->setSeries($series)->setSeasonNumber($number + 1)->setIsPublished(false);
                    $translations->applyRequest($season, ['name' => $prefix.' temporada '.$index.' '.$number], 'es');
                    $em->persist($season);
                    for ($i = 0; $i < $count; $i++) {
                        $video = (new Video())->setSeason($season)->setEpisodeNumber($i + 1)->setFilepath('/test/preview.mp4')->setDuration(60)->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
                        $translations->applyRequest($video, ['title' => $prefix.' video '.$index.' '.$number.' '.$i], 'es');
                        $em->persist($video);
                    }
                }
                $em->flush();
            }
            $snapshot = [];
            foreach (['series', 'season', 'video', 'series_translation', 'season_translation', 'video_translation'] as $table) {
                $snapshot[$table] = $db->fetchAllAssociative('SELECT * FROM '.$table.' ORDER BY id');
            }
            $url = '/api/series/'.$seriesIds[2].'/deletion-preview';
            $client->request('GET', $url); self::assertResponseStatusCodeSame(401);
            $tokens = [];
            foreach (['admin', 'user', 'super'] as $role) {
                $client->jsonRequest('POST', '/api/login', ['email' => $prefix.'_'.$role.'@example.test', 'password' => 'Preview-Test-42']);
                self::assertResponseIsSuccessful();
                $tokens[$role] = json_decode($client->getResponse()->getContent(), true)['token'];
            }
            $client->request('GET', $url, server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens['user']]);
            self::assertResponseStatusCodeSame(403);
            $client->request('GET', $url, server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens['super']]);
            self::assertResponseStatusCodeSame(200);
            $client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$tokens['admin']);
            foreach ([[0, 0, 0], [1, 1, 1], [2, 3, 3]] as [$index, $seasons, $videos]) {
                foreach (['es', 'en'] as $locale) {
                    $client->request('GET', '/api/series/'.$seriesIds[$index].'/deletion-preview?locale='.$locale);
                    self::assertResponseStatusCodeSame(200);
                    $data = json_decode($client->getResponse()->getContent(), true)['data'];
                    self::assertSame($seasons, $data['seasonCount']); self::assertSame($videos, $data['videoCount']);
                    self::assertSame($locale, $data['locale']);
                    self::assertSame($locale, $data['resolvedLocale']);
                    self::assertStringContainsString($locale === 'es' ? 'español' : 'English', $data['title']);
                    self::assertStringContainsString($data['title'], $data['confirmationMessage']);
                    self::assertStringContainsString($seasons.($locale === 'es' ? ($seasons === 1 ? ' temporada' : ' temporadas') : ($seasons === 1 ? ' season' : ' seasons')), $data['confirmationMessage']);
                    self::assertStringContainsString($videos.($locale === 'es' ? ($videos === 1 ? ' video' : ' videos') : ($videos === 1 ? ' video' : ' videos')), $data['confirmationMessage']);
                    self::assertStringContainsString($locale === 'es' ? 'Esta acción no se puede deshacer.' : 'This action cannot be undone.', $data['confirmationMessage']);
                    self::assertStringContainsString('no-store', $client->getResponse()->headers->get('Cache-Control'));
                }
            }
            $client->request('GET', $url);
            self::assertResponseIsSuccessful();
            $data = json_decode($client->getResponse()->getContent(), true)['data'];
            self::assertSame('en', $data['locale']);
            self::assertStringContainsString('Are you sure', $data['confirmationMessage']);
            $client->request('GET', $url.'?locale=en-US');
            self::assertResponseIsSuccessful();
            $data = json_decode($client->getResponse()->getContent(), true)['data'];
            self::assertSame('en', $data['resolvedLocale']);
            self::assertStringContainsString('Are you sure', $data['confirmationMessage']);
            $missing = (int) $db->fetchOne('SELECT MAX(id) FROM series') + 100000;
            $client->request('GET', '/api/series/'.$missing.'/deletion-preview'); self::assertResponseStatusCodeSame(404);
            $client->request('GET', $url.'?locale=invalid!'); self::assertResponseStatusCodeSame(400);
            foreach ($snapshot as $table => $rows) self::assertSame($rows, $db->fetchAllAssociative('SELECT * FROM '.$table.' ORDER BY id'), 'Preview must not modify '.$table);
        } finally {
            foreach ($seriesIds as $id) {
                $videoIds = $db->fetchFirstColumn('SELECT v.id FROM video v JOIN season s ON s.id=v.season_id WHERE s.series_id=?', [$id]);
                foreach ($videoIds as $videoId) $db->executeStatement('DELETE FROM video WHERE id=?', [$videoId]);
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
