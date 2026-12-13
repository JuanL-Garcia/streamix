<?php
namespace App\Tests\Api;

use App\Tests\Support\StreamingFixtures;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class SeriesDetailTest extends WebTestCase
{
    public function testPublishedCountsExactDescriptionsPaginationAndPersonalResume(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class); $db = $em->getConnection();
        $fixtures = new StreamingFixtures($db, $em); $tagId = null;
        try {
            $owner = $fixtures->user(); $other = $fixtures->user();
            $videos = []; $seriesId = $seasonId = $secondSeason = $hiddenSeason = null;
            for ($i = 0; $i < 12; $i++) {
                $video = $fixtures->video(); $videos[] = $video;
                $source = $fixtures->source($video);
                $season = (int) $db->fetchOne('SELECT season_id FROM video WHERE id=?', [$video['id']]);
                if ($i === 0) { $seasonId = $season; $seriesId = (int) $db->fetchOne('SELECT series_id FROM season WHERE id=?', [$season]); }
                elseif ($i < 10) $db->update('video', ['season_id' => $seasonId, 'episode_number' => $i + 1], ['id' => $video['id']]);
                else { $db->update('season', ['series_id' => $seriesId, 'season_number' => $i - 8, 'is_published' => $i === 10 ? 1 : 0], ['id' => $season]); if ($i === 10) $secondSeason = $season; else $hiddenSeason = $season; }
                $db->insert('video_translation', ['video_id' => $video['id'], 'locale' => 'es', 'title' => 'Episodio '.$i, 'description' => 'Descripción episodio '.$i, 'slug' => 'detail-'.bin2hex(random_bytes(8))]);
                if ($i === 0) { $fixtures->track($video, $source); $fixtures->track($video, $source, 'subtitle', 2); }
            }
            $db->update('series', ['poster' => '/series-poster.jpg'], ['id' => $seriesId]);
            $db->update('season', ['poster' => '/season-poster.jpg'], ['id' => $seasonId]);
            $db->insert('series_translation', ['series_id' => $seriesId, 'locale' => 'es', 'title' => 'La vida en otro mundo', 'description' => 'Descripción solo en español', 'slug' => 'detail-'.bin2hex(random_bytes(8))]);
            $db->insert('season_translation', ['season_id' => $seasonId, 'locale' => 'es', 'name' => 'El comienzo', 'description' => 'Acerca de esta temporada en español', 'slug' => 'detail-'.bin2hex(random_bytes(8))]);
            $db->insert('tag', ['code' => 'detail-'.bin2hex(random_bytes(8)), 'created_at' => '2026-10-28', 'updated_at' => '2026-10-28']); $tagId = (int) $db->lastInsertId();
            $db->insert('series_tag', ['series_id' => $seriesId, 'tag_id' => $tagId]);
            foreach ([[$owner->getId(), 0, 25, '2026-10-27'], [$owner->getId(), 10, 70, '2026-10-28'], [$other->getId(), 0, 400, '2027-01-01']] as [$uid, $index, $position, $updated]) {
                $db->insert('progress', ['user_id' => $uid, 'video_id' => $videos[$index]['id'], 'progress_seconds' => $position, 'completed' => 0, 'created_at' => $updated, 'updated_at' => $updated]);
            }
            $url = '/api/me/catalog/series/'.$seriesId;
            $client->request('GET', $url); self::assertResponseStatusCodeSame(401);
            $client->jsonRequest('POST', '/api/login', ['email' => $owner->getEmail(), 'password' => 'Regression-42!']); self::assertResponseIsSuccessful();
            $headers = ['HTTP_AUTHORIZATION' => 'Bearer '.json_decode($client->getResponse()->getContent(), true)['token']];
            $get = function ($path) use ($client, $headers) { $client->request('GET', $path, server: $headers); self::assertResponseIsSuccessful(); return json_decode($client->getResponse()->getContent(), true); };
            $detail = $get($url.'?locale=es');
            self::assertSame(2, $detail['seasonCount']); self::assertSame(11, $detail['episodeCount']);
            self::assertSame($secondSeason, $detail['resume']['seasonId']); self::assertSame($videos[10]['publicId'], $detail['resume']['videoPublicId']);
            self::assertSame('/series-poster.jpg', $detail['series']['poster']); self::assertSame('/season-poster.jpg', $detail['seasons'][0]['poster']);
            self::assertCount(1, $detail['series']['tags']); self::assertSame('Descripción solo en español', $detail['series']['description']);
            self::assertSame(10, $detail['seasons'][0]['episodeCount']); self::assertSame($videos[0]['publicId'], $detail['firstVideoPublicId']);
            $english = $get($url.'?locale=en'); self::assertNull($english['series']['description']); self::assertNull($english['seasons'][0]['description']);
            $page = $get($url.'/seasons/'.$seasonId.'/episodes?locale=es'); self::assertCount(8, $page['data']); self::assertSame(10, $page['pagination']['total']);
            self::assertSame(25, $page['data'][0]['positionSeconds']); self::assertSame(['en'], $page['data'][0]['audioLocales']); self::assertSame(['es'], $page['data'][0]['subtitleLocales']);
            self::assertSame('Descripción episodio 0', $page['data'][0]['description']);
            $page2 = $get($url.'/seasons/'.$seasonId.'/episodes?locale=es&page=2'); self::assertCount(2, $page2['data']); self::assertSame(9, $page2['data'][0]['episodeNumber']);
            $englishPage = $get($url.'/seasons/'.$seasonId.'/episodes?locale=en'); self::assertNull($englishPage['data'][0]['description']);
            $client->jsonRequest('POST', '/api/me/playback-sessions', ['videoPublicId' => $videos[0]['publicId'], 'deviceId' => 'detail-restart-test'], $headers); self::assertResponseIsSuccessful();
            $session = json_decode($client->getResponse()->getContent(), true)['data'];
            $client->jsonRequest('PUT', '/api/me/playback-sessions/'.$session['sessionPublicId'].'/progress', ['sourcePublicId' => $session['sourcePublicId'], 'sequence' => 1, 'positionSeconds' => 0, 'completed' => false, 'endSession' => true], $headers); self::assertResponseIsSuccessful();
            $afterRestart = $get($url);
            self::assertSame($videos[0]['publicId'], $afterRestart['resume']['videoPublicId']); self::assertSame(0, $afterRestart['resume']['positionSeconds']);
            $restartedPage = $get($url.'/seasons/'.$seasonId.'/episodes'); self::assertTrue($restartedPage['data'][0]['started']);
            $client->request('GET', $url.'/seasons/'.$hiddenSeason.'/episodes', server: $headers); self::assertResponseStatusCodeSame(404);
            $db->update('series', ['age_rating' => 18], ['id' => $seriesId]);
            $client->request('GET', $url, server: $headers); self::assertResponseStatusCodeSame(404);
            $client->request('GET', $url.'/seasons/'.$seasonId.'/episodes', server: $headers); self::assertResponseStatusCodeSame(404);
            $client->jsonRequest('PATCH', '/api/me/preferences', ['adultContentEnabled' => true], $headers); self::assertResponseIsSuccessful();
            self::assertSame(2, $get($url)['seasonCount']);
            $db->update('series', ['is_published' => 0], ['id' => $seriesId]);
            $client->request('GET', $url, server: $headers); self::assertResponseStatusCodeSame(404);
        } finally {
            if ($tagId) { $db->delete('series_tag', ['tag_id' => $tagId]); $db->delete('tag', ['id' => $tagId]); }
            $fixtures->cleanup();
        }
    }
}
