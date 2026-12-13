<?php
declare(strict_types=1);

namespace App\Tests\Regression;

use App\Tests\Support\StreamingFixtures;
use Symfony\Bundle\FrameworkBundle\{KernelBrowser, Test\WebTestCase};

final class PlaybackAuthorizationTest extends WebTestCase
{
    private KernelBrowser $client;
    private StreamingFixtures $fixtures;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client = static::createClient();
        self::assertSame('test', static::$kernel->getEnvironment());
        $registry = static::getContainer()->get('doctrine');
        $this->fixtures = new StreamingFixtures($registry->getConnection(), $registry->getManager());
    }

    protected function tearDown(): void
    {
        try { if (isset($this->fixtures)) { $this->fixtures->cleanup(); } }
        finally { parent::tearDown(); }
    }

    public function testSubscriptionIsAuthenticatedAndCannotRequestAnotherUserTopic(): void
    {
        $this->request('POST', '/api/me/playback-subscription', [], 401);
        $user = $this->fixtures->user();
        $login = $this->request('POST', '/api/login', ['email' => $user->getEmail(), 'password' => 'Regression-42!']);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$login['token']);
        $result = $this->request('POST', '/api/me/playback-subscription', [
            'topic' => 'urn:user:999999:playback', 'subscribe' => ['*'], 'publish' => ['*'],
        ]);
        $topic = 'urn:user:'.$user->getId().':playback';
        self::assertSame($topic, $result['data']['topic']);
        $response = $this->client->getResponse();
        self::assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $cookies = array_values(array_filter($response->headers->getCookies(), static fn($cookie): bool => $cookie->getName() === 'mercureAuthorization'));
        self::assertCount(1, $cookies);
        $cookie = $cookies[0];
        self::assertTrue($cookie->isHttpOnly());
        self::assertSame('strict', $cookie->getSameSite());
        self::assertSame('/.well-known/mercure', $cookie->getPath());
        self::assertGreaterThan(time(), $cookie->getExpiresTime());
        self::assertLessThanOrEqual(time() + 305, $cookie->getExpiresTime());
        $parts = explode('.', (string) $cookie->getValue());
        self::assertCount(3, $parts);
        $claims = json_decode(base64_decode(strtr($parts[1], '-_', '+/')), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame([$topic], $claims['mercure']['subscribe']);
        self::assertSame([], $claims['mercure']['publish'] ?? []);
        self::assertSame((string) $user->getId(), $claims['sub']);

        $this->client->setServerParameter('HTTPS', 'on');
        $this->request('POST', '/api/me/playback-subscription', []);
        foreach ($this->client->getResponse()->headers->getCookies() as $secureCookie) {
            if ($secureCookie->getName() === 'mercureAuthorization') { self::assertTrue($secureCookie->isSecure()); }
        }
    }

    public function testSessionsAndProgressCannotBeUsedByAnotherAccount(): void
    {
        $owner = $this->fixtures->user();
        $other = $this->fixtures->user();
        $video = $this->fixtures->video();
        $source = $this->fixtures->source($video);
        $login = $this->request('POST', '/api/login', ['email' => $owner->getEmail(), 'password' => 'Regression-42!']);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$login['token']);
        $session = $this->request('POST', '/api/me/playback-sessions', ['videoPublicId' => $video['publicId'], 'deviceId' => 'api-owner'], 201)['data']['sessionPublicId'];
        $body = ['sourcePublicId' => $source['publicId'], 'sequence' => 1, 'positionSeconds' => 120, 'completed' => false];
        $this->request('PUT', '/api/me/playback-sessions/'.$session.'/progress', $body);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        $this->request('GET', '/api/me/videos/'.$video['publicId'].'/progress', null, 401);
        $login = $this->request('POST', '/api/login', ['email' => $other->getEmail(), 'password' => 'Regression-42!']);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$login['token']);
        $this->request('PUT', '/api/me/playback-sessions/'.$session.'/progress', $body, 404);
        $state = $this->request('GET', '/api/me/videos/'.$video['publicId'].'/progress')['data'];
        self::assertSame(0, $state['positionSeconds']);
        self::assertSame('0', $state['revision']);
        $hidden = $this->fixtures->video(false);
        $this->fixtures->source($hidden);
        $this->request('POST', '/api/me/playback-sessions', ['videoPublicId' => $hidden['publicId'], 'deviceId' => 'hidden'], 404);
    }

    public function testMediaDescriptionIncludesOptionalSegmentTimes(): void
    {
        $user = $this->fixtures->user();
        $video = $this->fixtures->video();
        $source = $this->fixtures->source($video);
        $this->fixtures->db->update('video_source', [
            'playback_storage_key' => $source['publicId'].'/'.StreamingFixtures::uuid().'/'.StreamingFixtures::uuid().'/video/index.m3u8',
        ], ['id' => $source['id']]);
        $url = '/api/media/videos/'.$video['publicId'];
        $this->request('GET', $url, null, 401);
        $login = $this->request('POST', '/api/login', ['email' => $user->getEmail(), 'password' => 'Regression-42!']);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer '.$login['token']);
        $empty = $this->request('GET', $url)['data']['segments'];
        self::assertSame(['introStart' => null, 'introEnd' => null, 'creditsStart' => null, 'creditsEnd' => null], $empty);
        $this->fixtures->db->update('video', ['intro_start' => 0, 'intro_end' => 40, 'credits_start' => 500, 'credits_end' => 590], ['id' => $video['id']]);
        self::assertSame(['introStart' => 0, 'introEnd' => 40, 'creditsStart' => 500, 'creditsEnd' => 590], $this->request('GET', $url)['data']['segments']);
    }

    private function request(string $method, string $path, ?array $body = null, int $status = 200): array
    {
        if ($body === null) { $this->client->request($method, $path); }
        else { $this->client->jsonRequest($method, $path, $body); }
        $response = $this->client->getResponse();
        // No incluir respuestas de login/cookies en mensajes de error.
        self::assertSame($status, $response->getStatusCode(), $method.' '.$path);
        return json_decode($response->getContent(), true, 512, JSON_THROW_ON_ERROR);
    }
}
