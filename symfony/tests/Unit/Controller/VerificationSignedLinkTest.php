<?php

declare(strict_types=1);
namespace App\Tests\Unit\Controller;

use App\Controller\Auth\VerifyEmailController;
use App\Entity\User;
use App\Repository\UserRepository;
use App\Service\InterfaceLocaleResolver;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\DependencyInjection\Container;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\UriSigner;
use Symfony\Component\Routing\Generator\UrlGenerator;
use Symfony\Component\Routing\RequestContext;
use Symfony\Component\Routing\Route;
use Symfony\Component\Routing\RouteCollection;
use Symfony\Contracts\Translation\TranslatorInterface;
use SymfonyCasts\Bundle\VerifyEmail\Generator\VerifyEmailTokenGenerator;
use SymfonyCasts\Bundle\VerifyEmail\Util\VerifyEmailQueryUtility;
use SymfonyCasts\Bundle\VerifyEmail\VerifyEmailHelper;

final class VerificationSignedLinkTest extends TestCase
{
    public static function cases(): iterable
    {
        foreach (['es', 'en'] as $locale) {
            foreach (['text/html', 'application/json'] as $accept) {
                foreach (['expired', 'invalid', 'success', 'already_verified'] as $result) {
                    yield "$locale $accept $result" => [$locale, $accept, $result];
                }
            }
        }
    }

    #[DataProvider('cases')]
    public function testRealSignatureAndControllerResult(string $locale, string $accept, string $result): void
    {
        $user = (new User())->setUsername('Test')->setEmail('test@example.test')
            ->setIsVerified($result === 'already_verified')->setInterfaceLocale($locale);
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, 42);
        $routes = new RouteCollection();
        $routes->add('api_verify_email', new Route('/api/verify-email'));
        $signer = new UriSigner('isolated-test-key');
        $helper = new VerifyEmailHelper(new UrlGenerator($routes, new RequestContext()), $signer,
            new VerifyEmailQueryUtility(), new VerifyEmailTokenGenerator('isolated-test-key'),
            $result === 'expired' ? -60 : 3600);
        $url = $helper->generateSignature('api_verify_email', '42', 'test@example.test', ['id' => 42])->getSignedUrl();
        $request = Request::create($url, 'GET', [], [], [], ['HTTP_ACCEPT' => $accept]);
        self::assertTrue($signer->checkRequest($request));
        if ($result === 'expired') self::assertLessThan(time(), $request->query->getInt('expires'));
        if ($result === 'invalid') {
            $request = Request::create($url . '&tampered=1', 'GET', [], [], [], ['HTTP_ACCEPT' => $accept]);
            self::assertFalse($signer->checkRequest($request));
        }
        $request->setLocale($locale);
        $repo = $this->createStub(UserRepository::class);
        $repo->method('find')->willReturn($user);
        $em = $this->createMock(EntityManagerInterface::class);
        $em->expects($result === 'success' ? self::once() : self::never())->method('flush');
        $translator = $this->createStub(TranslatorInterface::class);
        $translator->method('trans')->willReturnArgument(0);
        $controller = new VerifyEmailController($helper, $translator,
            new InterfaceLocaleResolver(['es', 'en'], 'es'), 'http://localhost:5173');
        $controller->setContainer(new Container());
        $response = $controller->verifyUserEmail($request, $repo, $em);
        self::assertTrue($response->headers->hasCacheControlDirective('no-store'));
        self::assertSame('no-referrer', $response->headers->get('Referrer-Policy'));
        self::assertSame(in_array($result, ['success', 'already_verified'], true), $user->isVerified());
        if ($accept === 'text/html') {
            self::assertSame(303, $response->getStatusCode());
            self::assertSame("http://localhost:5173/verify-email?result=$result&locale=$locale", $response->headers->get('Location'));
        } else {
            self::assertSame(in_array($result, ['success', 'already_verified'], true) ? 200 : 400, $response->getStatusCode());
            $body = json_decode((string) $response->getContent(), true);
            self::assertSame($result, $body['result']);
            self::assertSame(match ($result) {
                'expired' => 'VERIFICATION_LINK_EXPIRED', 'invalid' => 'VERIFICATION_LINK_INVALID',
                'success' => 'EMAIL_VERIFIED', default => 'EMAIL_ALREADY_VERIFIED',
            }, $body['code']);
        }
    }
}
