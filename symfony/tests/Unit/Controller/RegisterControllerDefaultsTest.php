<?php

declare(strict_types=1);

namespace App\Tests\Unit\Controller;

use App\Controller\Auth\RegisterController;
use App\Entity\User;
use App\Repository\UserRepository;
use App\Security\EmailVerifier;
use App\Service\InterfaceLocaleResolver;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Bridge\Twig\Mime\TemplatedEmail;
use Symfony\Component\DependencyInjection\Container;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

final class RegisterControllerDefaultsTest extends TestCase
{
    public static function locales(): iterable
    {
        yield 'Spanish' => ['es'];
        yield 'English' => ['en'];
    }

    #[DataProvider('locales')]
    public function testRegistrationEnforcesDefaultsAndEmailLocale(string $locale): void
    {
        $translator = $this->createStub(TranslatorInterface::class);
        $translator->method('trans')->willReturnArgument(0);
        $controller = new RegisterController($translator);
        $controller->setContainer(new Container());
        $hasher = $this->createMock(UserPasswordHasherInterface::class);
        $hasher->expects(self::once())->method('hashPassword')
            ->with(self::isInstanceOf(User::class), ' DemoPassword123! ')->willReturn('test-hash');
        $repository = $this->createMock(UserRepository::class);
        $repository->expects(self::once())->method('findOneBy')->with(['email' => 'demo@example.test'])->willReturn(null);
        $manager = $this->createMock(EntityManagerInterface::class);
        $captured = null;
        $manager->expects(self::once())->method('persist')->willReturnCallback(function (object $entity) use (&$captured): void {
            self::assertInstanceOf(User::class, $entity);
            $captured = $entity;
        });
        $manager->expects(self::once())->method('flush');
        $verifier = $this->createMock(EmailVerifier::class);
        $verifier->expects(self::once())->method('sendEmailConfirmation')->with(
            'api_verify_email',
            self::callback(function (User $user) use ($locale): bool {
                return $user->getInterfaceLocale() === $locale && $user->isVerified() === false;
            }),
            self::callback(function (TemplatedEmail $email) use ($locale): bool {
                return $email->getLocale() === $locale && $email->getTo()[0]->getAddress() === 'demo@example.test';
            }),
        );
        $request = Request::create('/api/register', 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode([
            'username' => ' demo ', 'email' => ' demo@example.test ', 'password' => ' DemoPassword123! ',
            'interfaceLocale' => $locale,
            // These client-supplied values must never define registration defaults.
            'roles' => ['ROLE_SUPER_USER'], 'theme' => 'dark',
            'preferredAudioLocale' => 'ja', 'preferredSubtitleLocale' => 'en', 'subtitlesEnabled' => true,
        ], JSON_THROW_ON_ERROR));
        $request->setLocale($locale);
        $response = $controller->register($request, $hasher, $manager, $verifier, new InterfaceLocaleResolver(['es', 'en'], 'es'), $repository);
        self::assertSame(201, $response->getStatusCode());
        self::assertInstanceOf(User::class, $captured);
        self::assertSame('demo', $captured->getUsername());
        self::assertSame('demo@example.test', $captured->getEmail());
        self::assertSame($locale, $captured->getInterfaceLocale());
        self::assertSame(['ROLE_USER'], $captured->getRoles());
        self::assertNull($captured->getTheme());
        self::assertNull($captured->getPreferredAudioLocale());
        self::assertNull($captured->getPreferredSubtitleLocale());
        self::assertFalse($captured->isSubtitlesEnabled());
        self::assertFalse($captured->isVerified());
        self::assertSame('test-hash', $captured->getPassword());
        self::assertNotNull($captured->getCreatedAt());
        self::assertNotNull($captured->getUpdatedAt());
        $body = json_decode((string) $response->getContent(), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('REGISTRATION_PENDING_VERIFICATION', $body['code']);
        self::assertArrayNotHasKey('token', $body);
        self::assertStringNotContainsString('DemoPassword123', (string) $response->getContent());
        self::assertStringNotContainsString('test-hash', (string) $response->getContent());
    }
}
