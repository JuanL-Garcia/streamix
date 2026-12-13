<?php
namespace App\Tests\Api;

use App\Tests\Support\StreamingFixtures;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class UserCatalogTest extends WebTestCase
{
    public function testPublicationRecencyAdultPreferenceSearchAndDirectAccess(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        $fixtures = new StreamingFixtures($db, $em);
        $marker = 'catalog-'.bin2hex(random_bytes(6));
        $tagId = null;
        try {
            $user = $fixtures->user(); $other = $fixtures->user();
            self::assertFalse($user->isAdultContentEnabled());
            $series = []; $videos = []; $sources = [];
            for ($i = 0; $i < 5; $i++) {
                $video = $fixtures->video($i !== 4); $videos[] = $video;
                $source = $fixtures->source($video); $sources[] = $source;
                $db->update('video_source', ['playback_storage_key' => $source['publicId'].'/'.StreamingFixtures::uuid().'/'.StreamingFixtures::uuid().'/video/index.m3u8'], ['id' => $source['id']]);
                $id = (int) $db->fetchOne('SELECT se.series_id FROM video v JOIN season se ON se.id=v.season_id WHERE v.id=?', [$video['id']]);
                $series[] = $id;
                $db->update('series', ['age_rating' => $i === 3 ? 18 : 13, 'updated_at' => '2090-01-0'.($i + 1).' 12:00:00'], ['id' => $id]);
                $db->executeStatement('UPDATE season SET updated_at = ? WHERE series_id = ?', ['2089-01-01 12:00:00', $id]);
                $db->insert('series_translation', ['series_id' => $id, 'locale' => 'es', 'title' => $marker.' '.$i, 'description' => 'Descripción '.$marker, 'slug' => $marker.'-'.$i]);
            }
            // A newly published season promotes its series above later series edits; unpublished seasons do not.
            $db->executeStatement('UPDATE season SET updated_at = ? WHERE series_id = ?', ['2091-01-01 12:00:00', $series[0]]);
            $db->insert('season', ['series_id' => $series[2], 'season_number' => 2, 'is_published' => 0, 'created_at' => '2095-01-01', 'updated_at' => '2095-01-01']);
            $db->insert('tag', ['code' => $marker, 'created_at' => '2026-10-28', 'updated_at' => '2026-10-28']); $tagId = (int) $db->lastInsertId();
            $db->insert('tag_translation', ['tag_id' => $tagId, 'locale' => 'es', 'name' => 'Acción', 'slug' => 'accion-'.$marker]);
            $db->insert('series_tag_aggregated', ['series_id' => $series[1], 'tag_id' => $tagId]);
            foreach ([[$user->getId(), 0, false], [$user->getId(), 3, false], [$other->getId(), 1, false], [$user->getId(), 2, true]] as [$uid, $index, $completed]) {
                $db->insert('progress', ['user_id' => $uid, 'video_id' => $videos[$index]['id'], 'progress_seconds' => 120, 'completed' => (int) $completed, 'created_at' => '2026-10-28', 'updated_at' => '2026-10-28']);
            }
            $client->request('GET', '/api/me/catalog'); self::assertResponseStatusCodeSame(401);
            $client->jsonRequest('POST', '/api/login', ['email' => $user->getEmail(), 'password' => 'Regression-42!']);
            self::assertResponseIsSuccessful(); $token = json_decode($client->getResponse()->getContent(), true)['token'];
            $headers = ['HTTP_AUTHORIZATION' => 'Bearer '.$token];
            $catalog = function (string $query = '') use ($client, $headers): array {
                $client->request('GET', '/api/me/catalog'.$query, server: $headers); self::assertResponseIsSuccessful();
                return json_decode($client->getResponse()->getContent(), true);
            };
            $data = $catalog('?search='.$marker);
            self::assertSame([$series[0], $series[2], $series[1]], array_column($data['data'], 'id'));
            self::assertSame([$series[0], $series[2], $series[1]], array_column($data['featured'], 'id'));
            self::assertSame([$videos[0]['publicId']], array_column($data['continueWatching'], 'videoPublicId'));
            self::assertStringContainsString('no-store', $client->getResponse()->headers->get('Cache-Control'));
            // Una serie publicada necesita al menos una temporada publicada para aparecer en el catálogo.
            $db->executeStatement('UPDATE season SET is_published = 0 WHERE series_id = ?', [$series[1]]);
            $withoutPublishedSeasons = $catalog('?search='.$marker);
            self::assertNotContains($series[1], array_column($withoutPublishedSeasons['data'], 'id'));
            self::assertNotContains($series[1], array_column($withoutPublishedSeasons['featured'], 'id'));
            self::assertSame(2, $withoutPublishedSeasons['pagination']['total']);
            $db->executeStatement('UPDATE season SET is_published = 1 WHERE series_id = ?', [$series[1]]);

            self::assertSame([], $catalog('?search='.$marker.'&ageRating=18')['data']);
            self::assertSame([], $catalog('?genre=adult')['data']);
            self::assertSame([$series[1]], array_column($catalog('?search='.$marker.'&genre=action')['data'], 'id'));
            self::assertSame(3, $catalog('?search='.$marker.'&sort=title&order=ASC')['pagination']['total']);
            $seasonId = $db->fetchOne('SELECT season_id FROM video WHERE id=?', [$videos[3]['id']]);
            foreach (['/api/series/'.$series[3], '/api/seasons/'.$seasonId, '/api/videos/'.$videos[3]['id'], '/api/videos/public/'.$videos[3]['publicId'], '/api/media/videos/'.$videos[3]['publicId'], '/api/me/videos/'.$videos[3]['publicId'].'/progress'] as $path) {
                $client->request('GET', $path, server: $headers); self::assertResponseStatusCodeSame(404);
            }
            foreach (['/api/series?search='.$marker, '/api/seasons?seriesId='.$series[3], '/api/videos?seasonId='.$seasonId] as $path) {
                $client->request('GET', $path, server: $headers); self::assertResponseIsSuccessful();
                $rows = json_decode($client->getResponse()->getContent(), true)['data'];
                if (str_starts_with($path, '/api/series')) self::assertNotContains($series[3], array_column($rows, 'id')); else self::assertSame([], $rows);
            }
            $client->jsonRequest('POST', '/api/me/playback-sessions', ['videoPublicId' => $videos[3]['publicId'], 'deviceId' => 'catalog-test'], $headers); self::assertResponseStatusCodeSame(404);
            $client->jsonRequest('PATCH', '/api/me/preferences', ['adultContentEnabled' => 'true'], $headers); self::assertResponseStatusCodeSame(400);
            $client->jsonRequest('PATCH', '/api/me/preferences', ['adultContentEnabled' => true], $headers); self::assertResponseIsSuccessful();
            self::assertTrue(json_decode($client->getResponse()->getContent(), true)['preferences']['adultContentEnabled']);
            $data = $catalog('?search='.$marker);
            self::assertContains($series[3], array_column($data['data'], 'id'));
            self::assertContains($series[3], array_column($data['featured'], 'id'));
            self::assertCount(2, $data['continueWatching']);
            $client->request('GET', '/api/videos/public/'.$videos[3]['publicId'], server: $headers); self::assertResponseIsSuccessful();
            $client->request('GET', '/api/media/videos/'.$videos[3]['publicId'], server: $headers); self::assertResponseIsSuccessful();
            $client->jsonRequest('PATCH', '/api/me/preferences', ['adultContentEnabled' => false], $headers); self::assertResponseIsSuccessful();
            self::assertNotContains($series[3], array_column($catalog('?search='.$marker)['data'], 'id'));
            $db->update('user', ['roles' => json_encode(['ROLE_ADMIN'])], ['id' => $user->getId()]);
            $client->request('GET', '/api/series/'.$series[3], server: $headers); self::assertResponseIsSuccessful();
            // Administrative metadata access stays available; the personal catalog still honors the opt-in.
            self::assertNotContains($series[3], array_column($catalog('?search='.$marker)['data'], 'id'));
        } finally {
            if ($tagId) { $db->delete('series_tag_aggregated', ['tag_id' => $tagId]); $db->delete('tag_translation', ['tag_id' => $tagId]); $db->delete('tag', ['id' => $tagId]); }
            $fixtures->cleanup();
        }
    }
}
