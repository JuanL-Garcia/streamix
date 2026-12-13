<?php

namespace App\Tests\Api;

use App\Entity\User;
use App\Entity\UserSession;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

final class ApiSmokeTest extends WebTestCase
{
    public function testLoginRejectsInvalidPayload(): void
    {
        $client = static::createClient();

        $client->jsonRequest('POST', '/api/login', []);

        self::assertResponseStatusCodeSame(400);
        self::assertResponseHeaderSame('content-type', 'application/json');
    }

    public function testMeEndpointRequiresAuthentication(): void
    {
        $client = static::createClient();

        $client->request('GET', '/api/me', server: [
            'HTTP_ACCEPT' => 'application/json',
        ]);

        self::assertResponseStatusCodeSame(401);
    }

    public function testSeriesListRequiresAuthentication(): void
    {
        $client = static::createClient();

        $client->request('GET', '/api/series', server: [
            'HTTP_ACCEPT' => 'application/json',
        ]);

        self::assertResponseStatusCodeSame(401);
    }

    public function testAuthenticatedUserCanAccessMeAndSeriesList(): void
    {
        $client = static::createClient();

        $this->ensureTestUserExists();

        $client->jsonRequest('POST', '/api/login', [
            'email' => 'api-smoke@example.test',
            'password' => 'Smoke_Test999',
            'force_close' => true,
        ], server: [
            'HTTP_X_DEVICE_NAME' => 'Api Smoke Browser',
            'HTTP_X_DEVICE_TYPE' => 'desktop',
            'HTTP_X_DEVICE_ID' => 'api-smoke-browser',
            'HTTP_X_PLATFORM' => 'browser',
            'HTTP_X_APP_VERSION' => '1.0.0-test',
            'HTTP_X_CLIENT_TIMEZONE' => 'America/Mexico_City',
            'HTTP_USER_AGENT' => 'StreamingAppTest/1.0',
        ]);

        self::assertResponseIsSuccessful();

        $loginResponse = json_decode($client->getResponse()->getContent(), true);

        self::assertIsArray($loginResponse);
        self::assertArrayHasKey('token', $loginResponse);
        self::assertNotEmpty($loginResponse['token']);
        self::assertArrayHasKey('session', $loginResponse);
        self::assertArrayHasKey('id', $loginResponse['session']);

        $token = $loginResponse['token'];
        $sessionId = $loginResponse['session']['id'];

        $session = static::getContainer()
            ->get(EntityManagerInterface::class)
            ->getRepository(UserSession::class)
            ->find($sessionId);

        self::assertSame('Api Smoke Browser', $session?->getDeviceName());
        self::assertSame('desktop', $session?->getDeviceType());
        self::assertSame('api-smoke-browser', $session?->getDeviceId());
        self::assertSame('browser', $session?->getPlatform());
        self::assertSame('1.0.0-test', $session?->getAppVersion());
        self::assertSame('America/Mexico_City', $session?->getClientTimezone());

        $client->request('GET', '/api/me', server: [
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_AUTHORIZATION' => sprintf('Bearer %s', $token),
        ]);

        self::assertResponseIsSuccessful();

        $meResponse = json_decode($client->getResponse()->getContent(), true);

        self::assertIsArray($meResponse);
        self::assertSame('api-smoke@example.test', $meResponse['email'] ?? null);

        $client->request('GET', '/api/series/', server: [
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_AUTHORIZATION' => sprintf('Bearer %s', $token),
        ]);

        self::assertResponseRedirects('/api/series', 301);

        $client->request('GET', '/api/series', server: [
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_AUTHORIZATION' => sprintf('Bearer %s', $token),
        ]);

        self::assertResponseIsSuccessful();
    }

    public function testSessionRefreshReturnsRenewedToken(): void
    {
        $client = static::createClient();
        $this->ensureTestUserExists();

        $token = $this->loginAndReturnToken($client, 'refresh-device');

        $client->request('POST', '/api/session/refresh', server: [
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_AUTHORIZATION' => sprintf('Bearer %s', $token),
        ]);

        self::assertResponseIsSuccessful();

        $refreshResponse = json_decode($client->getResponse()->getContent(), true);

        self::assertIsArray($refreshResponse);
        self::assertArrayHasKey('token', $refreshResponse);
        self::assertNotEmpty($refreshResponse['token']);
        self::assertArrayHasKey('session', $refreshResponse);
        self::assertArrayHasKey('expiresAt', $refreshResponse['session']);
    }

    public function testThirdLoginInvalidatesPreviousActiveSessions(): void
    {
        $client = static::createClient();
        $this->ensureTestUserExists();

        $firstToken = $this->loginAndReturnToken($client, 'first-device');
        $this->loginAndReturnToken($client, 'second-device');
        $thirdToken = $this->loginAndReturnToken($client, 'third-device');

        $client->request('GET', '/api/me', server: [
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_AUTHORIZATION' => sprintf('Bearer %s', $firstToken),
        ]);

        self::assertResponseStatusCodeSame(401);

        $client->request('GET', '/api/me', server: [
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_AUTHORIZATION' => sprintf('Bearer %s', $thirdToken),
        ]);

        self::assertResponseIsSuccessful();
    }

    private function ensureTestUserExists(): void
    {
        $container = static::getContainer();
        $entityManager = $container->get(EntityManagerInterface::class);
        $passwordHasher = $container->get(UserPasswordHasherInterface::class);

        $user = $entityManager->getRepository(User::class)->findOneBy([
            'email' => 'api-smoke@example.test',
        ]);

        if (!$user) {
            $user = new User();
            $user->setEmail('api-smoke@example.test');
            $user->setUsername('terius53');
            $user->setRoles(['ROLE_ADMIN']);
            $user->setInterfaceLocale('es');
            $user->setCreatedAt(new \DateTimeImmutable());
        }

        $user->setPassword($passwordHasher->hashPassword($user, 'Smoke_Test999'));
        $user->setUpdatedAt(new \DateTimeImmutable());
        $user->setIsVerified(true);

        $entityManager->persist($user);
        $entityManager->flush();
    }

    private function loginAndReturnToken($client, string $deviceId): string
    {
        $client->jsonRequest('POST', '/api/login', [
            'email' => 'api-smoke@example.test',
            'password' => 'Smoke_Test999',
        ], server: [
            'HTTP_X_DEVICE_NAME' => sprintf('Test %s', $deviceId),
            'HTTP_X_DEVICE_TYPE' => 'desktop',
            'HTTP_X_DEVICE_ID' => $deviceId,
            'HTTP_X_PLATFORM' => 'browser',
            'HTTP_X_APP_VERSION' => '1.0.0-test',
            'HTTP_X_CLIENT_TIMEZONE' => 'America/Mexico_City',
            'HTTP_USER_AGENT' => 'StreamingAppTest/1.0',
        ]);

        self::assertResponseIsSuccessful();

        $response = json_decode($client->getResponse()->getContent(), true);

        self::assertIsArray($response);
        self::assertArrayHasKey('token', $response);

        return $response['token'];
    }
}
