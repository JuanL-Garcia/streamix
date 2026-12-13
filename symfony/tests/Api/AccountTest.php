<?php
namespace App\Tests\Api;

use App\Entity\User;
use App\Tests\Support\StreamingFixtures;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class AccountTest extends WebTestCase
{
    public function testAccountOwnershipCredentialsPreferencesAndRevocation(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $db = $em->getConnection();
        self::assertStringEndsWith('_test', $db->getDatabase());
        $prefix = 'account_'.bin2hex(random_bytes(6));
        $ids = [];
        try {
            foreach (['owner', 'other'] as $name) {
                $user = (new User())->setEmail($prefix.$name.'@example.test')->setUsername($prefix.$name)
                    ->setRoles(['ROLE_USER'])->setInterfaceLocale('es')->setIsVerified(true)
                    ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable())
                    ->setPassword(password_hash('Current-Password-42', PASSWORD_BCRYPT));
                $em->persist($user); $em->flush(); $ids[] = $user->getId();
            }
            $login = function (string $name) use ($client, $prefix): array {
                $client->jsonRequest('POST', '/api/login', ['email' => $prefix.$name.'@example.test', 'password' => 'Current-Password-42']);
                self::assertResponseIsSuccessful();
                return json_decode($client->getResponse()->getContent(), true);
            };
            $first = $login('owner'); $current = $login('owner'); $other = $login('other');
            $headers = ['HTTP_AUTHORIZATION' => 'Bearer '.$current['token']];
            $client->request('GET', '/api/me/sessions'); self::assertResponseStatusCodeSame(401);
            $client->request('GET', '/api/me/sessions', server: $headers); self::assertResponseIsSuccessful();
            $sessions = json_decode($client->getResponse()->getContent(), true)['sessions'];
            self::assertCount(2, $sessions);
            self::assertCount(1, array_filter($sessions, static fn ($s) => $s['isCurrent']));
            self::assertArrayNotHasKey('sessionToken', $sessions[0]);
            self::assertStringContainsString('no-store', $client->getResponse()->headers->get('Cache-Control'));
            $client->request('DELETE', '/api/me/sessions/'.$other['session']['id'], server: $headers); self::assertResponseStatusCodeSame(404);
            $client->request('DELETE', '/api/me/sessions/'.$current['session']['id'], server: $headers); self::assertResponseStatusCodeSame(409);
            $client->request('DELETE', '/api/me/sessions/'.$first['session']['id'], server: $headers); self::assertResponseIsSuccessful();
            $client->request('GET', '/api/me', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$first['token']]); self::assertResponseStatusCodeSame(401);
            $client->jsonRequest('PATCH', '/api/me/preferences', ['preferredAudioLocale' => 'ja', 'preferredSubtitleLocale' => 'en', 'subtitlesEnabled' => true], $headers);
            self::assertResponseIsSuccessful();
            $additional = $login('owner');
            $client->jsonRequest('PATCH', '/api/me/credentials', ['currentPassword' => 'wrong', 'newPassword' => 'Replacement-42'], $headers);
            self::assertResponseStatusCodeSame(422);
            $client->jsonRequest('PATCH', '/api/me/credentials', ['currentPassword' => 'Current-Password-42', 'newPassword' => 'short'], $headers);
            self::assertResponseStatusCodeSame(422);
            self::assertSame('INVALID_PASSWORD', json_decode($client->getResponse()->getContent(), true)['code']);
            $client->jsonRequest('PATCH', '/api/me/credentials', ['currentPassword' => 'Current-Password-42', 'email' => $prefix.'other@example.test'], $headers);
            self::assertResponseStatusCodeSame(409);
            $client->jsonRequest('PATCH', '/api/me/credentials', ['currentPassword' => 'Current-Password-42', 'newPassword' => 'Replacement-42'], $headers);
            self::assertResponseIsSuccessful();
            $client->request('GET', '/api/me', server: $headers); self::assertResponseIsSuccessful();
            $client->request('GET', '/api/me', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$additional['token']]); self::assertResponseStatusCodeSame(401);
            self::assertTrue(password_verify('Replacement-42', $db->fetchOne('SELECT password FROM user WHERE id = ?', [$ids[0]])));
            $client->jsonRequest('PATCH', '/api/me/credentials', ['currentPassword' => 'Replacement-42', 'email' => $prefix.'updated@example.test'], $headers);
            self::assertResponseIsSuccessful();
            self::assertTrue(json_decode($client->getResponse()->getContent(), true)['requiresLogin']);
            self::assertSame($prefix.'updated@example.test', $db->fetchOne('SELECT email FROM user WHERE id = ?', [$ids[0]]));
            self::assertSame(0, (int) $db->fetchOne('SELECT is_verified FROM user WHERE id = ?', [$ids[0]]));
            $client->request('GET', '/api/me', server: $headers); self::assertResponseStatusCodeSame(401);
        } finally {
            foreach ($ids as $id) { $db->delete('user_session', ['user_id' => $id]); $db->delete('user', ['id' => $id]); }
        }
    }

    public function testPasswordValidationAndChangeDoNotRequireConfiguredMailer(): void
    {
        // A malformed SMTP DSN used to break argument resolution before validation.
        $previousEnv = $_ENV['MAILER_DSN'] ?? null;
        $previousServer = $_SERVER['MAILER_DSN'] ?? null;
        $previousProcess = getenv('MAILER_DSN');
        $_ENV['MAILER_DSN'] = $_SERVER['MAILER_DSN'] = 'invalid-mailer-dsn';
        putenv('MAILER_DSN=invalid-mailer-dsn');
        $fixtures = null;
        try {
            $client = static::createClient();
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $db = $em->getConnection();
            $fixtures = new StreamingFixtures($db, $em);
            $user = $fixtures->user();
            $client->jsonRequest('POST', '/api/login', ['email' => $user->getEmail(), 'password' => 'Regression-42!']);
            self::assertResponseIsSuccessful();
            $headers = ['HTTP_AUTHORIZATION' => 'Bearer '.json_decode($client->getResponse()->getContent(), true)['token']];
            $originalHash = $db->fetchOne('SELECT password FROM user WHERE id = ?', [$user->getId()]);
            $sessionCount = $db->fetchOne('SELECT COUNT(*) FROM user_session WHERE user_id = ? AND is_active = 1', [$user->getId()]);
            foreach (['', 'short', '1234567', str_repeat('a', 73), str_repeat('á', 37), "valid\0password", null, ['invalid']] as $invalid) {
                $client->jsonRequest('PATCH', '/api/me/credentials', ['currentPassword' => 'Regression-42!', 'newPassword' => $invalid], $headers);
                self::assertResponseStatusCodeSame(422);
                self::assertSame('INVALID_PASSWORD', json_decode($client->getResponse()->getContent(), true)['code']);
                self::assertSame($originalHash, $db->fetchOne('SELECT password FROM user WHERE id = ?', [$user->getId()]));
                self::assertSame($sessionCount, $db->fetchOne('SELECT COUNT(*) FROM user_session WHERE user_id = ? AND is_active = 1', [$user->getId()]));
            }
            $client->jsonRequest('PATCH', '/api/me/credentials', ['currentPassword' => 'Regression-42!', 'newPassword' => 'Updated-Password-42!'], $headers);
            self::assertResponseIsSuccessful();
            self::assertSame('PASSWORD_UPDATED', json_decode($client->getResponse()->getContent(), true)['code']);
            self::assertTrue(password_verify('Updated-Password-42!', $db->fetchOne('SELECT password FROM user WHERE id = ?', [$user->getId()])));
            $client->request('GET', '/api/me', server: $headers);
            self::assertResponseIsSuccessful();
        } finally {
            $fixtures?->cleanup();
            self::ensureKernelShutdown();
            if ($previousEnv === null) unset($_ENV['MAILER_DSN']); else $_ENV['MAILER_DSN'] = $previousEnv;
            if ($previousServer === null) unset($_SERVER['MAILER_DSN']); else $_SERVER['MAILER_DSN'] = $previousServer;
            putenv($previousProcess === false ? 'MAILER_DSN' : 'MAILER_DSN='.$previousProcess);
        }
    }

}
