<?php
declare(strict_types=1);
namespace App\Tests\Unit\Controller;

use App\Controller\Auth\LoginController;
use App\Controller\Auth\ResendVerificationController;
use App\Entity\User;
use App\Repository\UserRepository;
use App\Security\EmailVerifier;
use App\Service\EmailMasker;
use App\Service\InterfaceLocaleResolver;
use App\Service\PendingVerificationContext;
use App\Service\UserSessionTokenService;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Bridge\Twig\Mime\TemplatedEmail;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\DependencyInjection\Container;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;
use Symfony\Contracts\Translation\TranslatorInterface;

final class VerificationFlowTest extends TestCase
{
    private function user(): User
    {
        $user = (new User())->setUsername('Demo')->setEmail('demo@example.test')->setPassword('test-hash')->setIsVerified(false)->setInterfaceLocale('en');
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, 42);
        return $user;
    }
    private function translator(): TranslatorInterface
    {
        $translator = $this->createStub(TranslatorInterface::class);
        $translator->method('trans')->willReturnArgument(0);
        return $translator;
    }
    private function context(User $user): PendingVerificationContext
    {
        $repo = $this->createStub(UserRepository::class);
        $repo->method('find')->willReturn($user);
        return new PendingVerificationContext(new ArrayAdapter(), new EmailMasker(), $repo);
    }
    private function limiter(string $id, int $limit = 10): RateLimiterFactory
    {
        return new RateLimiterFactory(['id' => $id, 'policy' => 'sliding_window', 'limit' => $limit, 'interval' => '15 minutes'], new InMemoryStorage());
    }
    public static function loginCases(): iterable
    {
        yield 'wrong password' => [false, false, 401];
        yield 'pending account' => [true, false, 403];
        yield 'verified account' => [true, true, 200];
    }
    #[DataProvider('loginCases')]
    public function testLoginOnlyProvidesContextAfterCorrectCredentials(bool $validPassword, bool $verified, int $status): void
    {
        $user = $this->user()->setIsVerified($verified);
        $repo = $this->createStub(UserRepository::class);
        $repo->method('findOneBy')->willReturn($user);
        $hasher = $this->createMock(UserPasswordHasherInterface::class);
        $hasher->expects(self::once())->method('isPasswordValid')->with($user, 'Password123!')->willReturn($validPassword);
        $sessions = $this->createMock(UserSessionTokenService::class);
        if ($verified && $validPassword) {
            $sessions->expects(self::once())->method('createLoginSession')->willReturn(['token' => 'test-access-token']);
        } else {
            $sessions->expects(self::never())->method('createLoginSession');
        }
        $context = $this->context($user);
        $controller = new LoginController($this->translator());
        $controller->setContainer(new Container());
        $request = Request::create('/api/login', 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode(['email' => 'demo@example.test', 'password' => 'Password123!']));
        $request->setLocale('es');
        $response = $controller->login($request, $repo, $hasher, $sessions, $context);
        self::assertSame($status, $response->getStatusCode());
        self::assertTrue($response->headers->hasCacheControlDirective('no-store'));
        $body = json_decode((string) $response->getContent(), true);
        self::assertStringNotContainsString('Password123!', (string) $response->getContent());
        self::assertStringNotContainsString('demo@example.test', (string) $response->getContent());
        if ($status === 403) {
            self::assertSame('EMAIL_NOT_VERIFIED', $body['code']);
            self::assertSame('Demo', $body['verification']['username']);
            self::assertSame('d***@exa***.test', $body['verification']['maskedEmail']);
            self::assertSame($user, $context->resolvePendingAccount($body['verification']['contextToken']));
            self::assertArrayNotHasKey('token', $body);
        } else {
            self::assertArrayNotHasKey('verification', $body);
        }
    }
    public static function resendCases(): iterable
    {
        yield 'valid context' => ['valid', 202];
        yield 'malformed token' => ['malformed', 410];
        yield 'unknown token' => ['unknown', 410];
        yield 'verified since issue' => ['verified', 410];
        yield 'extra email rejected' => ['email', 400];
        yield 'IP limit' => ['ip', 429];
        yield 'email limit' => ['limit', 429];
        yield 'transport failure' => ['transport', 202];
    }
    #[DataProvider('resendCases')]
    public function testContextualResend(string $scenario, int $status): void
    {
        $user = $this->user();
        $context = $this->context($user);
        $token = $context->issue($user)['contextToken'];
        $ip = $this->limiter('ip', 1);
        $email = $this->limiter('email', 1);
        if ($scenario === 'verified') $user->setIsVerified(true);
        if ($scenario === 'ip') $ip->create('127.0.0.1')->consume(1);
        if ($scenario === 'limit') $email->create(hash('sha256', 'demo@example.test'))->consume(1);
        $body = ['contextToken' => $token];
        if ($scenario === 'malformed') $body['contextToken'] = 'bad';
        if ($scenario === 'unknown') $body['contextToken'] = str_repeat('0', 64);
        if ($scenario === 'email') $body['email'] = 'other@example.test';
        $verifier = $this->createMock(EmailVerifier::class);
        if (in_array($scenario, ['valid', 'transport'], true)) {
            $invocation = $verifier->expects(self::once())->method('sendEmailConfirmation')->with(
                'api_verify_email', $user,
                self::callback(static fn(TemplatedEmail $mail): bool => $mail->getLocale() === 'en' && $mail->getTo()[0]->getAddress() === 'demo@example.test'),
            );
            if ($scenario === 'transport') $invocation->willThrowException(new TransportException('Mail failed'));
        } else {
            $verifier->expects(self::never())->method('sendEmailConfirmation');
        }
        $controller = new ResendVerificationController($this->translator());
        $controller->setContainer(new Container());
        $request = Request::create('/api/verify-email/resend', 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json', 'REMOTE_ADDR' => '127.0.0.1'], json_encode($body));
        $request->setLocale('es');
        $response = $controller($request, $context, $verifier, new InterfaceLocaleResolver(['es', 'en'], 'es'), new NullLogger(), $ip, $email);
        self::assertSame($status, $response->getStatusCode());
        self::assertTrue($response->headers->hasCacheControlDirective('no-store'));
        self::assertSame('no-referrer', $response->headers->get('Referrer-Policy'));
        $json = json_decode((string) $response->getContent(), true);
        self::assertSame(match ($status) {
            202 => 'VERIFICATION_RESEND_REQUESTED', 410 => 'VERIFICATION_CONTEXT_INVALID',
            429 => 'RATE_LIMITED', default => 'INVALID_REQUEST',
        }, $json['code']);
        if ($status === 429) self::assertGreaterThan(0, (int) $response->headers->get('Retry-After'));
        self::assertStringNotContainsString($token, (string) $response->getContent());
        self::assertStringNotContainsString('demo@example.test', (string) $response->getContent());
        self::assertStringNotContainsString('test-hash', (string) $response->getContent());
        self::assertSame($scenario === 'verified', $user->isVerified());
    }
    public static function configuredLimitCases(): iterable
    {
        yield 'account: fourth request rejected' => [false];
        yield 'IP: eleventh request rejected' => [true];
    }

    #[DataProvider('configuredLimitCases')]
    public function testConfiguredLimitsWithSequentialRequests(bool $ipScenario): void
    {
        $config = \Symfony\Component\Yaml\Yaml::parseFile(dirname(__DIR__, 3) . '/config/packages/rate_limiter.yaml')['framework']['rate_limiter'];
        $ip = new RateLimiterFactory(['id' => 'sequence_ip'] + $config['verification_resend_ip'], new InMemoryStorage());
        $email = new RateLimiterFactory(['id' => 'sequence_email'] + $config['verification_resend_email'], new InMemoryStorage());
        self::assertSame(10, $config['verification_resend_ip']['limit']);
        self::assertSame(3, $config['verification_resend_email']['limit']);
        $user = $this->user();
        $context = $this->context($user);
        $verifier = $this->createMock(EmailVerifier::class);
        $verifier->expects($ipScenario ? self::never() : self::exactly(3))->method('sendEmailConfirmation');
        $controller = new ResendVerificationController($this->translator());
        $controller->setContainer(new Container());
        $allowed = $ipScenario ? 10 : 3;
        for ($index = 0; $index <= $allowed; ++$index) {
            // New contexts must not reset the account's quota.
            $token = $ipScenario ? 'invalid' : $context->issue($user)['contextToken'];
            $request = Request::create('/api/verify-email/resend', 'POST', [], [], [],
                ['CONTENT_TYPE' => 'application/json', 'REMOTE_ADDR' => '192.0.2.1'], json_encode(['contextToken' => $token]));
            $response = $controller($request, $context, $verifier,
                new InterfaceLocaleResolver(['es', 'en'], 'es'), new NullLogger(), $ip, $email);
            self::assertSame($index === $allowed ? 429 : ($ipScenario ? 410 : 202), $response->getStatusCode());
        }
        $body = json_decode((string) $response->getContent(), true);
        self::assertSame('RATE_LIMITED', $body['code']);
        self::assertTrue($response->headers->has('Retry-After'));
        self::assertGreaterThan(0, (int) $response->headers->get('Retry-After'));
        self::assertLessThanOrEqual(900, (int) $response->headers->get('Retry-After'));
        self::assertFalse($user->isVerified());
    }
}
