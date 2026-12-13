<?php
namespace App\Tests\Api;

use App\Tests\Support\StreamingFixtures;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class EpisodeNavigationTest extends WebTestCase
{
    public function testNeighborsCrossSeasonsSkipUnavailableAndRespectVisibility(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        $fixtures = new StreamingFixtures($db, $em);
        try {
            $user = $fixtures->user();
            $videos = []; $seasons = []; $sources = [];
            for ($i = 0; $i < 5; $i++) {
                $videos[$i] = $fixtures->video();
                $sources[$i] = $fixtures->source($videos[$i]);
                $seasons[$i] = (int) $db->fetchOne('SELECT season_id FROM video WHERE id = ?', [$videos[$i]['id']]);
            }
            $seriesId = (int) $db->fetchOne('SELECT series_id FROM season WHERE id = ?', [$seasons[0]]);
            $db->update('video', ['season_id' => $seasons[0], 'episode_number' => 2], ['id' => $videos[1]['id']]);
            $db->update('video', ['season_id' => $seasons[0], 'episode_number' => 3], ['id' => $videos[2]['id']]);
            // Episode 3 is not ready; season 2 is hidden; season 3 is the next playable episode.
            $db->update('video_source', ['status' => 'processing'], ['id' => $sources[2]['id']]);
            $db->update('season', ['series_id' => $seriesId, 'season_number' => 2, 'is_published' => 0], ['id' => $seasons[3]]);
            $db->update('season', ['series_id' => $seriesId, 'season_number' => 3], ['id' => $seasons[4]]);
            $db->update('video', ['thumbnail' => '/next.jpg'], ['id' => $videos[4]['id']]);
            foreach (['es' => 'El regreso', 'en' => 'The return'] as $locale => $title) {
                $db->insert('video_translation', ['video_id' => $videos[4]['id'], 'locale' => $locale, 'title' => $title, 'slug' => bin2hex(random_bytes(8))]);
                $db->insert('season_translation', ['season_id' => $seasons[4], 'locale' => $locale, 'name' => $locale === 'es' ? 'Tercera temporada' : 'Third season', 'slug' => bin2hex(random_bytes(8))]);
            }
            $url = fn(int $index) => '/api/me/catalog/videos/'.$videos[$index]['publicId'].'/navigation';
            $client->request('GET', $url(1)); self::assertResponseStatusCodeSame(401);
            $client->jsonRequest('POST', '/api/login', ['email' => $user->getEmail(), 'password' => 'Regression-42!']);
            self::assertResponseIsSuccessful();
            $headers = ['HTTP_AUTHORIZATION' => 'Bearer '.json_decode($client->getResponse()->getContent(), true)['token']];
            $get = function(string $path) use ($client, $headers): array {
                $client->request('GET', $path, server: $headers); self::assertResponseIsSuccessful();
                self::assertStringContainsString('no-store', $client->getResponse()->headers->get('Cache-Control'));
                return json_decode($client->getResponse()->getContent(), true);
            };
            $db->insert('series_translation', ['series_id' => $seriesId, 'locale' => 'es', 'title' => 'Serie de prueba', 'slug' => bin2hex(random_bytes(8))]);
            $db->insert('video_translation', ['video_id' => $videos[1]['id'], 'locale' => 'es', 'title' => 'Segundo episodio', 'slug' => bin2hex(random_bytes(8))]);
            $middle = $get($url(1).'?locale=es');
            self::assertSame(['seriesTitle' => 'Serie de prueba', 'seasonNumber' => 1, 'episodeNumber' => 2, 'episodeTitle' => 'Segundo episodio', 'isMovie' => false], $middle['nowPlaying']);
            $db->update('series_translation', ['description' => 'Descripción serie'], ['series_id' => $seriesId, 'locale' => 'es']);
            $db->insert('season_translation', ['season_id' => $seasons[0], 'locale' => 'es', 'name' => 'Inicio', 'description' => 'Descripción temporada', 'slug' => bin2hex(random_bytes(8))]);
            $db->update('video_translation', ['description' => 'Descripción capítulo'], ['video_id' => $videos[1]['id'], 'locale' => 'es']);
            $pause = $get($url(1).'?locale=es')['pauseInfo'];
            self::assertSame('Descripción capítulo', $pause['description']);
            self::assertSame('Serie de prueba', $pause['title']);
            self::assertSame(2, $pause['seasonCount']); self::assertSame(4, $pause['episodeCount']);
            self::assertNull($get($url(1).'?locale=en')['pauseInfo']['description']);
            $db->update('video_translation', ['description' => '   '], ['video_id' => $videos[1]['id'], 'locale' => 'es']);
            self::assertSame('Descripción temporada', $get($url(1).'?locale=es')['pauseInfo']['description']);
            $db->update('season_translation', ['description' => null], ['season_id' => $seasons[0], 'locale' => 'es']);
            self::assertSame('Descripción serie', $get($url(1).'?locale=es')['pauseInfo']['description']);
            $db->update('series_translation', ['description' => null], ['series_id' => $seriesId, 'locale' => 'es']);
            self::assertNull($get($url(1).'?locale=es')['pauseInfo']['description']);

            $movie = $fixtures->video(); $fixtures->source($movie);
            $moviePath = '/api/me/catalog/videos/'.$movie['publicId'].'/navigation';
            self::assertTrue($get($moviePath)['nowPlaying']['isMovie']);
            $movieSeriesId = (int) $db->fetchOne('SELECT se.series_id FROM video v JOIN season se ON se.id = v.season_id WHERE v.id = ?', [$movie['id']]);
            // Hidden seasons still prevent the one-season/one-episode movie heuristic.
            $db->update('season', ['series_id' => $movieSeriesId, 'season_number' => 2, 'is_published' => 0], ['id' => $seasons[1]]);
            self::assertFalse($get($moviePath)['nowPlaying']['isMovie']);
            self::assertSame($videos[0]['publicId'], $middle['previous']['publicId']);
            self::assertSame($videos[4]['publicId'], $middle['next']['publicId']);
            self::assertSame('El regreso', $middle['next']['title']);
            self::assertSame('Tercera temporada', $middle['next']['seasonName']);
            self::assertSame('/next.jpg', $middle['next']['thumbnail']);
            self::assertSame(600, $middle['next']['duration']);
            self::assertSame('The return', $get($url(1).'?locale=en')['next']['title']);
            // The panel includes all episodes in published seasons, disabling unavailable media.
            self::assertArrayNotHasKey('seasons', $middle);
            $panel = $get($url(1).'?locale=es&includeEpisodes=1');
            self::assertSame([$seasons[0], $seasons[4]], array_column($panel['seasons'], 'id'));
            self::assertSame(array_column(array_slice($videos, 0, 3), 'publicId'), array_column($panel['seasons'][0]['episodes'], 'publicId'));
            self::assertTrue($panel['seasons'][0]['episodes'][0]['playbackReady']);
            self::assertFalse($panel['seasons'][0]['episodes'][2]['playbackReady']);
            self::assertSame('El regreso', $panel['seasons'][1]['episodes'][0]['title']);
            self::assertSame('Third season', $get($url(1).'?locale=en&includeEpisodes=1')['seasons'][1]['name']);
            self::assertNull($get($url(0))['previous']);
            $last = $get($url(4)); self::assertNull($last['next']);
            self::assertSame($videos[1]['publicId'], $last['previous']['publicId']);
            // Empty playback paths must also be skipped, even if the status is ready.
            $db->update('video_source', ['playback_storage_key' => ' '], ['id' => $sources[1]['id']]);
            self::assertSame($videos[0]['publicId'], $get($url(4))['previous']['publicId']);
            foreach ([2, 3] as $index) { $client->request('GET', $url($index), server: $headers); self::assertResponseStatusCodeSame(404); }
            $db->update('series', ['age_rating' => 18], ['id' => $seriesId]);
            $client->request('GET', $url(0), server: $headers); self::assertResponseStatusCodeSame(404);
            $client->jsonRequest('PATCH', '/api/me/preferences', ['adultContentEnabled' => true], $headers); self::assertResponseIsSuccessful();
            self::assertSame($videos[4]['publicId'], $get($url(0))['next']['publicId']);
            $db->update('series', ['is_published' => 0], ['id' => $seriesId]);
            $client->request('GET', $url(0), server: $headers); self::assertResponseStatusCodeSame(404);
        } finally {
            $fixtures->cleanup();
        }
    }
}
