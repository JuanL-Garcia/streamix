<?php

namespace App\Tests\Api;

use App\Entity\MediaJob;
use App\Entity\User;
use App\Tests\Support\StreamingFixtures;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class ProcessingQueueTest extends WebTestCase
{
    public function testPermissionsPaginationAndDurableJobs(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        self::assertStringEndsWith('_test', $db->getDatabase());
        $prefix = 'queue_'.bin2hex(random_bytes(6));
        $users = [];
        $jobs = [];
        $fixtures = new StreamingFixtures($db, $em);
        try {
            $video = $fixtures->video();
            $published = $fixtures->source($video);
            $latest = $fixtures->source($video, 2, false);
            $db->update('video_source', ['status' => 'uploaded'], ['id' => $latest['id']]);
            foreach (['user' => 'ROLE_USER', 'admin' => 'ROLE_ADMIN', 'super' => 'ROLE_SUPER_USER'] as $name => $role) {
                $user = (new User())->setEmail($prefix.$name.'@example.test')->setUsername($prefix.$name)
                    ->setRoles([$role])->setInterfaceLocale('es')->setIsVerified(true)
                    ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable())
                    ->setPassword(password_hash('Queue-Test-42', PASSWORD_BCRYPT));
                $em->persist($user);
                $em->flush();
                $users[] = $user->getId();
            }
            foreach (['pending', 'succeeded', 'failed'] as $status) {
                $job = (new MediaJob())->setSourcePublicId('11111111-1111-4111-8111-111111111111')
                    ->setVideoPublicId('22222222-2222-4222-8222-222222222222')
                    ->setStage('cleanup_source')->setStatus($status)->setDeduplicationKey($prefix.$status)
                    ->setInputMetadata(['privatePath' => '/secret/storage']);
                if ($status !== 'succeeded') $job->setUpdatedAt(new \DateTimeImmutable('-2 days'));
                $em->persist($job);
                $em->flush();
                $jobs[$status] = $job->getPublicId();
            }
            $client->request('GET', '/api/admin/processing');
            self::assertResponseStatusCodeSame(401);
            foreach (['user', 'admin', 'super'] as $role) {
                $client->jsonRequest('POST', '/api/login', ['email' => $prefix.$role.'@example.test', 'password' => 'Queue-Test-42']);
                self::assertResponseIsSuccessful();
                $token = json_decode($client->getResponse()->getContent(), true)['token'];
                $headers = ['HTTP_AUTHORIZATION' => 'Bearer '.$token];
                $client->request('GET', '/api/admin/processing?limit=50', server: $headers);
                self::assertResponseStatusCodeSame($role === 'user' ? 403 : 200);
                if ($role === 'user') continue;
                $body = json_decode($client->getResponse()->getContent(), true);
                $ids = array_column($body['data'], 'id');
                self::assertContains('job:'.$jobs['pending'], $ids);
                self::assertContains('job:'.$jobs['succeeded'], $ids);
                self::assertNotContains('job:'.$jobs['failed'], $ids);
                self::assertContains('source:'.$published['publicId'], $ids);
                self::assertContains('source:'.$latest['publicId'], $ids);
                $sourceRow = $body['data'][array_search('source:'.$latest['publicId'], $ids, true)];
                self::assertSame('uploaded', $sourceRow['status']);
                self::assertSame('regression.mp4', $sourceRow['filename']);
                self::assertIsInt($sourceRow['seriesId']);
                self::assertStringNotContainsString('/secret/storage', $client->getResponse()->getContent());
                $row = $body['data'][array_search('job:'.$jobs['pending'], $ids, true)];
                self::assertTrue($row['active']);
                self::assertNull($row['seriesId']);
                self::assertSame('pending', $row['status']);
                $client->request('GET', '/api/admin/processing?limit=1', server: $headers);
                self::assertResponseIsSuccessful();
                self::assertCount(1, json_decode($client->getResponse()->getContent(), true)['data']);
                $client->request('GET', '/api/admin/processing?limit=51', server: $headers);
                self::assertResponseStatusCodeSame(400);
            }
        } finally {
            $fixtures->cleanup();
            foreach ($jobs as $id) $db->delete('media_job', ['public_id' => $id]);
            foreach ($users as $id) {
                $db->delete('user_session', ['user_id' => $id]);
                $db->delete('user', ['id' => $id]);
            }
        }
    }
}
