<?php
namespace App\Tests\Api;
use App\Entity\{User, Video, VideoTrack};
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

final class RegionalizationTest extends WebTestCase
{
    public function testLocalizedCatalogAndIndependentPlaybackPreferences(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $suffix = bin2hex(random_bytes(5));
        $email = 'regionalization_'.$suffix.'@example.test';
        $user = (new User())->setEmail($email)->setUsername('regionalization_'.$suffix)
            ->setRoles(['ROLE_ADMIN'])->setInterfaceLocale('es')->setIsVerified(true)
            ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable())
            ->setPreferredAudioLocale('ja')->setPreferredSubtitleLocale('en');
        $user->setPassword(static::getContainer()->get(UserPasswordHasherInterface::class)->hashPassword($user, 'Regionalization-Test-42'));
        $em->persist($user); $em->flush();
        $client->jsonRequest('POST', '/api/login', ['email' => $email, 'password' => 'Regionalization-Test-42']);
        self::assertResponseIsSuccessful();
        $token = json_decode($client->getResponse()->getContent(), true)['token'];
        $client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$token);

        $client->jsonRequest('POST', '/api/series?locale=es', [
            'title' => 'Serie '.$suffix, 'description' => 'Descripción', 'isPublished' => true,
            'translations' => [['locale' => 'en', 'title' => 'Series '.$suffix, 'description' => 'Description']],
        ]);
        self::assertResponseIsSuccessful();
        $series = json_decode($client->getResponse()->getContent(), true)['data']['id'];
        $client->jsonRequest('POST', '/api/seasons?locale=es', [
            'seriesId' => $series, 'name' => 'Temporada '.$suffix, 'seasonNumber' => 1, 'isPublished' => true,
            'translations' => [['locale' => 'en', 'name' => 'Season '.$suffix, 'description' => 'Season description']],
        ]);
        self::assertResponseIsSuccessful();
        $season = json_decode($client->getResponse()->getContent(), true)['data']['id'];
        $client->jsonRequest('POST', '/api/videos?locale=es', [
            'seasonId' => $season, 'title' => 'Episodio '.$suffix, 'description' => 'Sinopsis',
            'episodeNumber' => 1, 'filepath' => '/media/test.m3u8', 'duration' => 1200,
            'translations' => [['locale' => 'en', 'title' => 'Episode '.$suffix, 'description' => 'Synopsis']],
        ]);
        self::assertResponseIsSuccessful();
        $videoId = json_decode($client->getResponse()->getContent(), true)['data']['id'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $video = $em->find(Video::class, $videoId);
        $japanese = (new VideoTrack())->setType('audio')->setLocale('ja')->setLabel('Japanese')->setTrackIndex(0);
        $english = (new VideoTrack())->setType('audio')->setLocale('en')->setLabel('English')->setTrackIndex(1)->setIsDefault(true);
        $subtitle = (new VideoTrack())->setType('subtitle')->setLocale('en')->setLabel('English')->setTrackIndex(2);
        $video->addTrack($japanese)->addTrack($english)->addTrack($subtitle);
        $em->flush();
        $japaneseId = $japanese->getId();

        $client->request('GET', '/api/videos/'.$videoId.'?locale=en-GB');
        self::assertResponseIsSuccessful();
        $data = json_decode($client->getResponse()->getContent(), true)['data'];
        self::assertSame('Episode '.$suffix, $data['title']);
        self::assertSame('en', $data['resolvedLocale']);
        self::assertSame($japaneseId, $data['selectedTracks']['audioTrackId']);
        $slug = $data['slug'];

        $client->jsonRequest('PATCH', '/api/videos/'.$videoId.'?locale=en', ['description' => null]);
        self::assertResponseIsSuccessful();
        $data = json_decode($client->getResponse()->getContent(), true)['data'];
        self::assertSame('Episode '.$suffix, $data['title']);
        self::assertNull($data['description']);
        self::assertSame($slug, $data['slug']);

        $client->jsonRequest('PATCH', '/api/videos/'.$videoId.'?locale=fr', ['description' => 'No title']);
        self::assertResponseStatusCodeSame(400);
        $client->jsonRequest('PATCH', '/api/videos/'.$videoId, ['translations' => [
            ['locale' => 'en', 'title' => 'Duplicate A'], ['locale' => 'EN', 'title' => 'Duplicate B'],
        ]]);
        self::assertResponseStatusCodeSame(400);
        $client->request('GET', '/api/videos/'.$videoId.'?locale=en');
        self::assertResponseIsSuccessful();
        self::assertSame('Episode '.$suffix, json_decode($client->getResponse()->getContent(), true)['data']['title']);

        $client->jsonRequest('PATCH', '/api/me/preferences', ['interfaceLocale' => 'en']);
        self::assertResponseIsSuccessful();
        $prefs = json_decode($client->getResponse()->getContent(), true)['preferences'];
        self::assertSame('en', $prefs['interfaceLocale']);
        self::assertSame('ja', $prefs['preferredAudioLocale']);
        self::assertSame('en', $prefs['preferredSubtitleLocale']);
        $client->request('GET', '/api/videos/'.$videoId);
        self::assertResponseIsSuccessful();
        $data = json_decode($client->getResponse()->getContent(), true)['data'];
        self::assertSame('en', $data['locale']);
        self::assertSame($japaneseId, $data['selectedTracks']['audioTrackId']);

        $client->request('GET', '/api/seasons/'.$season.'?locale=en-US');
        self::assertResponseIsSuccessful();
        self::assertSame('Season '.$suffix, json_decode($client->getResponse()->getContent(), true)['data']['name']);
        $client->jsonRequest('PATCH', '/api/seasons/'.$season.'?locale=en', ['description' => null]);
        self::assertResponseIsSuccessful();
        self::assertNull(json_decode($client->getResponse()->getContent(), true)['data']['description']);
        $client->jsonRequest('PATCH', '/api/series/'.$series.'?locale=en', ['description' => null]);
        self::assertResponseIsSuccessful();
        $client->request('GET', '/api/series/'.$series.'?locale=en');
        self::assertResponseIsSuccessful();
        $data = json_decode($client->getResponse()->getContent(), true)['data'];
        self::assertSame('Series '.$suffix, $data['title']); self::assertNull($data['description']);

        $client->jsonRequest('POST', '/api/tags?locale=es', ['name' => 'Etiqueta '.$suffix, 'code' => 'tag_'.$suffix, 'translations' => [['locale' => 'en', 'name' => 'Tag '.$suffix]]]);
        self::assertResponseIsSuccessful();
        $tagId = json_decode($client->getResponse()->getContent(), true)['data']['id'];
        $client->jsonRequest('PATCH', '/api/tags/'.$tagId.'?locale=en', ['name' => 'Renamed '.$suffix]);
        self::assertResponseIsSuccessful();
        $client->request('GET', '/api/tags/'.$tagId.'?locale=en');
        self::assertResponseIsSuccessful();
        self::assertSame('tag_'.$suffix, json_decode($client->getResponse()->getContent(), true)['data']['code']);
        foreach (['/api/series?locale=en-US&sort=title', '/api/tags?locale=en-US&sort=name', '/api/seasons?seriesId='.$series, '/api/videos?seasonId='.$season] as $url) {
            $client->request('GET', $url); self::assertResponseIsSuccessful();
        }

        // Authorization must cover PATCH on every catalog resource.
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $user = $em->getRepository(User::class)->findOneBy(['email' => $email]);
        $user->setRoles(['ROLE_USER']); $em->flush();
        $client->jsonRequest('PATCH', '/api/series/'.$series, ['title' => 'Forbidden']);
        self::assertResponseStatusCodeSame(403);
    }
}
