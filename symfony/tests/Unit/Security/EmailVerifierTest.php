<?php

declare(strict_types=1);

namespace App\Tests\Unit\Security;

use App\Entity\User;
use App\Security\EmailVerifier;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Bridge\Twig\Mime\TemplatedEmail;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\UriSigner;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Routing\Generator\UrlGenerator;
use Symfony\Component\Routing\RequestContext;
use Symfony\Component\Routing\Route;
use Symfony\Component\Routing\RouteCollection;
use SymfonyCasts\Bundle\VerifyEmail\Generator\VerifyEmailTokenGenerator;
use SymfonyCasts\Bundle\VerifyEmail\Exception\InvalidSignatureException;
use SymfonyCasts\Bundle\VerifyEmail\Util\VerifyEmailQueryUtility;
use SymfonyCasts\Bundle\VerifyEmail\VerifyEmailHelper;

final class EmailVerifierTest extends TestCase
{
    public static function senders(): iterable
    {
        yield 'personalizado' => ['Streamix local <admin@example.test>', 'admin@example.test', 'Streamix local'];
        yield 'predeterminado' => [null, 'no-reply@streaming.local', 'Streamix'];
    }

    #[DataProvider('senders')]
    public function testSenderAndSignedLinkPreserveMessageAndPublicOrigin(?string $sender, string $address, string $name): void
    {
        $user = (new User())->setEmail('viewer@example.test')->setInterfaceLocale('en');
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, 42);
        $routes = new RouteCollection();
        $routes->add('api_verify_email', new Route('/api/verify-email'));
        $context = (new RequestContext())->fromRequest(Request::create('http://192.0.2.10:5173/api/register'));
        $helper = new VerifyEmailHelper(
            new UrlGenerator($routes, $context),
            new UriSigner('installation-test-secret'),
            new VerifyEmailQueryUtility(),
            new VerifyEmailTokenGenerator('installation-test-secret'),
            3600,
        );
        $email = (new TemplatedEmail())->to('viewer@example.test')->subject('Verify Streamix')
            ->htmlTemplate('registration/confirmation_email.html.twig')->context(['custom' => 'preserved']);
        $mailer = $this->createMock(MailerInterface::class);
        $mailer->expects(self::once())->method('send')->with(self::callback(
            static function (TemplatedEmail $message) use ($helper, $address, $name): bool {
                self::assertSame($address, $message->getFrom()[0]->getAddress());
                self::assertSame($name, $message->getFrom()[0]->getName());
                self::assertSame('viewer@example.test', $message->getTo()[0]->getAddress());
                self::assertSame('Verify Streamix', $message->getSubject());
                self::assertSame('preserved', $message->getContext()['custom']);
                self::assertSame('en', $message->getContext()['emailLocale']);
                $url = $message->getContext()['signedUrl'];
                self::assertStringStartsWith('http://192.0.2.10:5173/api/verify-email?', $url);
                $helper->validateEmailConfirmationFromRequest(Request::create($url), '42', 'viewer@example.test');
                try {
                    $helper->validateEmailConfirmationFromRequest(
                        Request::create(str_replace('192.0.2.10:5173', '192.0.2.11:5173', $url)),
                        '42',
                        'viewer@example.test',
                    );
                    self::fail('Un enlace con otro host debe conservar una firma inválida.');
                } catch (InvalidSignatureException) {
                    // La firma sigue vinculada al origen completo del enlace.
                }
                return true;
            }
        ));
        $manager = $this->createStub(EntityManagerInterface::class);
        $verifier = $sender === null
            ? new EmailVerifier($helper, $mailer, $manager)
            : new EmailVerifier($helper, $mailer, $manager, $sender);
        $verifier->sendEmailConfirmation('api_verify_email', $user, $email);
    }
}
