<?php

declare(strict_types = 1);

namespace App\Controller\Auth;

use App\Entity\User;
use App\Repository\UserRepository;
use App\Security\EmailVerifier;
use App\Service\InterfaceLocaleResolver;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bridge\Twig\Mime\TemplatedEmail;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

class RegisterController extends AbstractController
{
    public function __construct(
        private readonly TranslatorInterface $translator,
    ) {
    }

    public function register(
        Request $request,
        UserPasswordHasherInterface $userPasswordHasher,
        EntityManagerInterface $entityManager,
        EmailVerifier $emailVerifier,
        InterfaceLocaleResolver $interfaceLocales,
        UserRepository $userRepository,
    ): JsonResponse {
        if ($request->getContentTypeFormat() !== 'json') {
            return $this->errorResponse(
                $request,
                'UNSUPPORTED_MEDIA_TYPE',
                'auth.login.errors.content_type',
                415,
            );
        }

        try {
            $data = json_decode(
                $request->getContent(),
                false,
                512,
                JSON_THROW_ON_ERROR,
            );
        } catch (\JsonException) {
            return $this->errorResponse(
                $request,
                'INVALID_JSON',
                'auth.login.errors.invalid_json',
                400,
            );
        }

        if (!$data instanceof \stdClass) {
            return $this->errorResponse(
                $request,
                'INVALID_REQUEST',
                'auth.login.errors.invalid_body',
                400,
            );
        }

        $email = $data->email ?? null;
        $username = $data->username ?? null;
        $password = $data->password ?? null;

        // Conserva compatibilidad con el antiguo campo "language".
        // Un valor explícito inválido no se sustituye silenciosamente.
        $requestedLocale = property_exists($data, 'interfaceLocale')
            ? $data->interfaceLocale
            : (
                property_exists($data, 'language')
                    ? $data->language
                    : $request->getLocale()
            );

        $email = is_string($email) ? trim($email) : null;
        $username = is_string($username) ? trim($username) : null;

        $interfaceLocale = is_string($requestedLocale)
            ? $interfaceLocales->resolve($requestedLocale)
            : null;

        $errors = [];

        if (
            $email === null
            || strlen($email) > 180
            || filter_var($email, FILTER_VALIDATE_EMAIL) === false
        ) {
            $errors['email'] = $this->translate(
                $request,
                'auth.register.errors.email',
            );
        }

        if (
            $username === null
            || $username === ''
            || mb_strlen($username, 'UTF-8') > 100
        ) {
            $errors['username'] = $this->translate(
                $request,
                'auth.register.errors.username',
            );
        }

        // La contraseña no se recorta ni se transforma.
        // El límite en bytes evita truncamientos con bcrypt.
        if (
            !is_string($password)
            || mb_strlen($password, 'UTF-8') < 8
            || strlen($password) > 72
            || str_contains($password, "\0")
        ) {
            $errors['password'] = $this->translate(
                $request,
                'auth.register.errors.password',
            );
        }

        if ($interfaceLocale === null) {
            $errors['interfaceLocale'] = $this->translate(
                $request,
                'auth.register.errors.interface_locale',
            );
        }

        if ($errors !== []) {
            return $this->errorResponse(
                $request,
                'VALIDATION_ERROR',
                'auth.register.errors.validation',
                422,
                $errors,
            );
        }

        if ($userRepository->findOneBy(['email' => $email]) !== null) {
            return $this->duplicateEmailResponse($request);
        }

        $now = new \DateTimeImmutable();

        $user = new User();
        $user->setEmail($email);
        $user->setUsername($username);
        $user->setInterfaceLocale($interfaceLocale);
        $user->setPreferredAudioLocale(null);
        $user->setPreferredSubtitleLocale(null);
        $user->setSubtitlesEnabled(false);
        $user->setTheme(null);
        $user->setRoles(['ROLE_USER']);
        $user->setIsVerified(false);
        $user->setCreatedAt($now);
        $user->setUpdatedAt($now);
        $user->setIsVerified(false);
        $user->setRoles(['ROLE_USER']);

        $user->setPassword(
            $userPasswordHasher->hashPassword($user, $password),
        );

        // La restricción de BD también protege registros simultáneos.
        try {
            $entityManager->persist($user);
            $entityManager->flush();
        } catch (UniqueConstraintViolationException) {
            return $this->duplicateEmailResponse($request);
        }

        $emailVerifier->sendEmailConfirmation(
            'api_verify_email',
            $user,
            (new TemplatedEmail())
                ->to($user->getEmail())
                ->subject(
                    $this->translator->trans(
                        'email.verify.subject',
                        [],
                        'messages',
                        $interfaceLocale,
                    ),
                )
                ->htmlTemplate('registration/confirmation_email.html.twig')
                ->locale($interfaceLocale),
        );

        return $this->json(
            [
                'code' => 'REGISTRATION_PENDING_VERIFICATION',
                'message' => $this->translate(
                    $request,
                    'ok.user.registered',
                ),
            ],
            201,
            ['Cache-Control' => 'no-store'],
        );
    }

    private function duplicateEmailResponse(
        Request $request,
    ): JsonResponse {
        return $this->errorResponse(
            $request,
            'EMAIL_ALREADY_REGISTERED',
            'auth.register.errors.email_exists',
            409,
            [
                'email' => $this->translate(
                    $request,
                    'auth.register.errors.email_exists',
                ),
            ],
        );
    }

    private function translate(
        Request $request,
        string $key,
    ): string {
        return $this->translator->trans(
            $key,
            [],
            'messages',
            $request->getLocale(),
        );
    }

    private function errorResponse(
        Request $request,
        string $code,
        string $key,
        int $status,
        array $errors = [],
    ): JsonResponse {
        $message = $this->translate($request, $key);

        return $this->json(
            [
                'code' => $code,
                'message' => $message,
                'error' => $message,
                'errors' => (object) $errors,
            ],
            $status,
            ['Cache-Control' => 'no-store'],
        );
    }
}