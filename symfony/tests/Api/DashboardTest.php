<?php
namespace App\Tests\Api;

use App\Entity\User;
use App\Tests\Support\StreamingFixtures;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class DashboardTest extends WebTestCase
{
    public function testPermissionsRealTotalsAndAgeDistribution(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        self::assertStringEndsWith('_test', $db->getDatabase());
        $fixtures = new StreamingFixtures($db, $em);
        $prefix = 'dashboard_'.bin2hex(random_bytes(6));
        $users = [];
        try {
            foreach (['user' => 'ROLE_USER', 'admin' => 'ROLE_ADMIN', 'super' => 'ROLE_SUPER_USER'] as $name => $role) {
                $user = (new User())->setEmail($prefix.$name.'@example.test')->setUsername($prefix.$name)
                    ->setRoles([$role])->setInterfaceLocale('es')->setIsVerified(true)
                    ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable())
                    ->setPassword(password_hash('Dashboard-Test-42', PASSWORD_BCRYPT));
                $em->persist($user); $em->flush();
                $users[] = $user->getId();
            }
            $baseline = [];
            foreach (['users' => 'user', 'titles' => 'series', 'seasons' => 'season', 'videos' => 'video'] as $key => $table) {
                $baseline[$key] = (int) $db->fetchOne('SELECT COUNT(*) FROM '.$table);
            }
            $age13 = (int) $db->fetchOne('SELECT COUNT(*) FROM series WHERE age_rating = 13');
            $age18 = (int) $db->fetchOne('SELECT COUNT(*) FROM series WHERE age_rating = 18');
            foreach ([true, false] as $index => $published) {
                $video = $fixtures->video($published);
                $seriesId = $db->fetchOne('SELECT s.series_id FROM season s JOIN video v ON v.season_id = s.id WHERE v.id = ?', [$video['id']]);
                $db->update('series', ['age_rating' => $index === 0 ? 13 : 18], ['id' => $seriesId]);
                $fixtures->source($video);
                $fixtures->source($video, 2, false);
            }
            $client->request('GET', '/api/admin/dashboard');
            self::assertResponseStatusCodeSame(401);
            foreach (['user', 'admin', 'super'] as $role) {
                $client->jsonRequest('POST', '/api/login', ['email' => $prefix.$role.'@example.test', 'password' => 'Dashboard-Test-42']);
                self::assertResponseIsSuccessful();
                $token = json_decode($client->getResponse()->getContent(), true)['token'];
                $client->request('GET', '/api/admin/dashboard', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$token]);
                self::assertResponseStatusCodeSame($role === 'user' ? 403 : 200);
                if ($role === 'user') continue;
                $data = json_decode($client->getResponse()->getContent(), true)['data'];
                self::assertSame($baseline['users'], $data['totals']['users']);
                foreach (['titles', 'seasons', 'videos'] as $field) self::assertSame($baseline[$field] + 2, $data['totals'][$field]);
                self::assertSame($data['totals']['titles'], array_sum(array_column($data['distribution'], 'count')));
                $distribution = array_column($data['distribution'], 'count', 'ageRating');
                self::assertSame($age13 + 1, $distribution[13]);
                self::assertSame($age18 + 1, $distribution[18]);
                self::assertStringContainsString('no-store', $client->getResponse()->headers->get('Cache-Control'));
                self::assertArrayNotHasKey('email', $data);
            }
        } finally {
            $fixtures->cleanup();
            foreach ($users as $id) {
                $db->delete('user_session', ['user_id' => $id]);
                $db->delete('user', ['id' => $id]);
            }
        }
    }
}
