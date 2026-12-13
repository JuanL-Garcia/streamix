<?php

namespace App\Tests\Api;

use App\Entity\Series;
use App\Entity\User;
use App\Service\ContentTranslationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;

final class SeriesPosterTest extends WebTestCase
{
    public function testUploadPermissionsValidationReplacementAndPersistence(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        self::assertStringEndsWith('_test', $db->getDatabase());
        $prefix = 'poster_'.bin2hex(random_bytes(6));
        $userIds = [];
        $seriesId = null;
        $seasonId = null;
        $files = [];
        $temporary = [];
        $directory = static::getContainer()->getParameter('app.poster_directory');
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5XcAAAAASUVORK5CYII=');
        $upload = function (string $contents, string $name = 'poster.png') use (&$temporary): UploadedFile {
            $path = tempnam(sys_get_temp_dir(), 'poster_test_');
            file_put_contents($path, $contents);
            $temporary[] = $path;
            return new UploadedFile($path, $name, null, null, true);
        };

        try {
            foreach (['admin' => 'ROLE_ADMIN', 'user' => 'ROLE_USER', 'super' => 'ROLE_SUPER_USER'] as $name => $role) {
                $user = (new User())->setEmail($prefix.'_'.$name.'@example.test')
                    ->setUsername($prefix.'_'.$name)->setRoles([$role])->setInterfaceLocale('es')
                    ->setIsVerified(true)->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable())
                    ->setPassword(password_hash('Poster-Test-42', PASSWORD_BCRYPT));
                $em->persist($user);
                $em->flush();
                $userIds[] = $user->getId();
            }
            $series = (new Series())->setAgeRating(13)->setIsPublished(false)->setPoster(null);
            (new ContentTranslationService())->applyRequest($series, ['title' => $prefix], 'es');
            $em->persist($series);
            $em->flush();
            $seriesId = $series->getId();
            $url = '/api/series/'.$seriesId.'/poster';

            $client->request('POST', $url);
            self::assertResponseStatusCodeSame(401);
            $tokens = [];
            foreach (['admin', 'user', 'super'] as $role) {
                $client->jsonRequest('POST', '/api/login', ['email' => $prefix.'_'.$role.'@example.test', 'password' => 'Poster-Test-42']);
                self::assertResponseIsSuccessful();
                $tokens[$role] = json_decode($client->getResponse()->getContent(), true)['token'];
            }
            $client->request('POST', $url, files: ['poster' => $upload($png)],
                server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens['user']]);
            self::assertResponseStatusCodeSame(403);
            $client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$tokens['admin']);
            $client->request('POST', $url);
            self::assertResponseStatusCodeSame(422);
            $client->request('POST', $url, files: ['poster' => $upload('<svg xmlns="http://www.w3.org/2000/svg"/>', 'fake.png')]);
            self::assertResponseStatusCodeSame(422);
            $client->request('POST', $url, files: ['poster' => $upload(str_repeat('x', 5 * 1024 * 1024 + 1))]);
            self::assertResponseStatusCodeSame(422);
            self::assertNull($db->fetchOne('SELECT poster FROM series WHERE id = ?', [$seriesId]));

            foreach (['admin', 'super'] as $role) {
                $client->request('POST', $url, files: ['poster' => $upload($png, '../../untrusted.php')],
                    server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens[$role]]);
                self::assertResponseStatusCodeSame(200);
                $body = json_decode($client->getResponse()->getContent(), true)['data'];
                self::assertSame($seriesId, $body['id']);
                self::assertMatchesRegularExpression('~^https?://[^/]+/uploads/posters/[a-f0-9]{48}\.png$~', $body['poster']);
                $path = $directory.'/'.basename(parse_url($body['poster'], PHP_URL_PATH));
                $files[] = $path;
                self::assertFileExists($path);
                self::assertSame($png, file_get_contents($path));
                self::assertSame($body['poster'], $db->fetchOne('SELECT poster FROM series WHERE id = ?', [$seriesId]));
            }
            self::assertNotSame($files[0], $files[1]);
            $client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$tokens['admin']);
            $client->jsonRequest('POST', '/api/seasons?locale=es', [
                'seriesId' => $seriesId, 'seasonNumber' => 1, 'isPublished' => false,
                'translations' => [['locale' => 'es', 'name' => $prefix.' temporada', 'description' => 'Descripción']],
            ]);
            self::assertResponseStatusCodeSame(200);
            $seasonId = json_decode($client->getResponse()->getContent(), true)['data']['id'];
            $client->jsonRequest('PATCH', '/api/seasons/'.$seasonId.'?locale=es', [
                'translations' => [['locale' => 'es', 'name' => $prefix.' editada', 'description' => 'Actualizada']],
            ]);
            self::assertResponseStatusCodeSame(200);
            self::assertSame($prefix.' editada', json_decode($client->getResponse()->getContent(), true)['data']['name']);
            $seasonUrl = '/api/seasons/'.$seasonId.'/poster';
            $client->request('POST', $seasonUrl, files: ['poster' => $upload($png)],
                server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens['user']]);
            self::assertResponseStatusCodeSame(403);
            foreach (['admin', 'super'] as $role) {
                $client->request('POST', $seasonUrl, files: ['poster' => $upload($png)],
                    server: ['HTTP_AUTHORIZATION' => 'Bearer '.$tokens[$role]]);
                self::assertResponseStatusCodeSame(200);
                $posterUrl = json_decode($client->getResponse()->getContent(), true)['data']['poster'];
                $path = $directory.'/'.basename(parse_url($posterUrl, PHP_URL_PATH));
                $files[] = $path;
                self::assertSame($png, file_get_contents($path));
                self::assertSame($posterUrl, $db->fetchOne('SELECT poster FROM season WHERE id = ?', [$seasonId]));
            }
            $missing = (int) $db->fetchOne('SELECT MAX(id) FROM series') + 100000;
            $client->request('POST', '/api/series/'.$missing.'/poster', files: ['poster' => $upload($png)]);
            self::assertResponseStatusCodeSame(404);
        } finally {
            if ($seasonId !== null) $db->executeStatement('DELETE FROM season WHERE id = ?', [$seasonId]);
            if ($seriesId !== null) $db->executeStatement('DELETE FROM series WHERE id = ?', [$seriesId]);
            foreach ($userIds as $id) {
                $db->executeStatement('DELETE FROM user_session WHERE user_id = ?', [$id]);
                $db->executeStatement('DELETE FROM user WHERE id = ?', [$id]);
            }
            foreach (array_merge($files, $temporary) as $path) {
                if (is_file($path)) unlink($path);
            }
        }
    }
}
