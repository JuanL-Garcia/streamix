<?php

/** Valida la sesión actual y gestiona credenciales y revocación de otros dispositivos. */

declare(strict_types=1);

namespace App\Controller\Auth;

use App\Entity\User;
use App\Entity\UserSession;
use App\Security\EmailVerifier;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Bridge\Twig\Mime\TemplatedEmail;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Contracts\Translation\TranslatorInterface;

final class AccountController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly JWTTokenManagerInterface $jwt,
    ) {}

    private function reply(array $data, int $status = 200): JsonResponse
    {
        return $this->json($data, $status, ['Cache-Control' => 'private, no-store']);
    }

    // Relaciona el identificador del JWT con una sesión activa de la misma cuenta.
    private function currentSession(Request $request, User $user): ?UserSession
    {
        try {
            $payload = $this->jwt->parse(substr($request->headers->get('Authorization', ''), 7));
        } catch (\Exception) {
            return null;
        }
        $session = $this->em->getRepository(UserSession::class)->find($payload['sid'] ?? 0);
        return $session &&
            $session->getUser()?->getId() === $user->getId() &&
            $session->isActive() &&
            $session->getExpiresAt() > new \DateTimeImmutable()
            ? $session
            : null;
    }

    public function sessions(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if (!$user || !($current = $this->currentSession($request, $user))) {
            return $this->reply([], 401);
        }
        $sessions = $this->em
            ->getRepository(UserSession::class)
            ->createQueryBuilder('s')
            ->where('s.user = :user AND s.isActive = true AND s.expiresAt > :now')
            ->setParameter('user', $user)
            ->setParameter('now', new \DateTimeImmutable())
            ->orderBy('s.lastActivity', 'DESC')
            ->getQuery()
            ->getResult();
        return $this->reply([
            'sessions' => array_map(
                static fn(UserSession $s) => [
                    'id' => $s->getId(),
                    'deviceName' => $s->getDeviceName(),
                    'platform' => $s->getPlatform(),
                    'userAgent' => $s->getUserAgent(),
                    'ipAddress' => $s->getIpAddress(),
                    'lastActivity' => $s->getLastActivity()?->format(DATE_ATOM),
                    'createdAt' => $s->getCreatedAt()?->format(DATE_ATOM),
                    'isCurrent' => $s->getId() === $current->getId(),
                ],
                $sessions,
            ),
        ]);
    }

    public function revoke(int $id, Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if (!$user || !($current = $this->currentSession($request, $user))) {
            return $this->reply([], 401);
        }
        $session = $this->em->getRepository(UserSession::class)->find($id);
        if (!$session || $session->getUser()?->getId() !== $user->getId()) {
            return $this->reply(['code' => 'SESSION_NOT_FOUND'], 404);
        }
        // La revocación remota no puede cerrar la sesión desde la que se ejecuta la acción.
        if ($session->getId() === $current->getId()) {
            return $this->reply(['code' => 'CURRENT_SESSION_PROTECTED'], 409);
        }
        $session->setIsActive(false);
        $this->em->flush();
        return $this->reply(['code' => 'SESSION_REVOKED']);
    }

    public function credentials(
        Request $request,
        #[CurrentUser] ?User $user,
        UserPasswordHasherInterface $hasher,
        EmailVerifier $verifier,
        TranslatorInterface $translator,
    ): JsonResponse {
        if (!$user || !($current = $this->currentSession($request, $user))) {
            return $this->reply([], 401);
        }
        if ($request->getContentTypeFormat() !== 'json') {
            return $this->reply(['code' => 'INVALID_REQUEST'], 415);
        }
        try {
            $data = json_decode($request->getContent(), false, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->reply(['code' => 'INVALID_REQUEST'], 400);
        }
        if (
            !($data instanceof \stdClass) ||
            array_diff(array_keys((array) $data), ['currentPassword', 'email', 'newPassword']) ||
            (!property_exists($data, 'email') && !property_exists($data, 'newPassword'))
        ) {
            return $this->reply(['code' => 'INVALID_REQUEST'], 400);
        }
        if (
            !is_string($data->currentPassword ?? null) ||
            !$hasher->isPasswordValid($user, $data->currentPassword)
        ) {
            return $this->reply(['code' => 'INVALID_CURRENT_PASSWORD'], 422);
        }
        $email = $user->getEmail();
        if (property_exists($data, 'email')) {
            if (
                !is_string($data->email) ||
                strlen(trim($data->email)) > 180 ||
                !filter_var(trim($data->email), FILTER_VALIDATE_EMAIL)
            ) {
                return $this->reply(['code' => 'INVALID_EMAIL'], 422);
            }
            $email = trim($data->email);
            $other = $this->em->getRepository(User::class)->findOneBy(['email' => $email]);
            if ($other && $other->getId() !== $user->getId()) {
                return $this->reply(['code' => 'EMAIL_ALREADY_REGISTERED'], 409);
            }
        }
        if (
            property_exists($data, 'newPassword') &&
            (!is_string($data->newPassword) ||
                mb_strlen($data->newPassword) < 8 ||
                strlen($data->newPassword) > 72 ||
                str_contains($data->newPassword, "\0"))
        ) {
            return $this->reply(['code' => 'INVALID_PASSWORD'], 422);
        }
        $emailChanged = $email !== $user->getEmail();
        // Agrupa las credenciales y la revocación de sesiones para evitar actualizaciones parciales.
        $this->em->getConnection()->beginTransaction();
        try {
            $user->setEmail($email)->setUpdatedAt(new \DateTimeImmutable());
            if (property_exists($data, 'newPassword')) {
                $user->setPassword($hasher->hashPassword($user, $data->newPassword));
            }
            // Una dirección nueva pierde la verificación anterior y requiere confirmar el correo.
            if ($emailChanged) {
                $user->setIsVerified(false);
            }
            foreach (
                $this->em
                    ->getRepository(UserSession::class)
                    ->findBy(['user' => $user, 'isActive' => true])
                as $session
            ) {
                if ($emailChanged || $session->getId() !== $current->getId()) {
                    $session->setIsActive(false);
                }
            }
            $this->em->flush();
            if ($emailChanged) {
                $verifier->sendEmailConfirmation(
                    'api_verify_email',
                    $user,
                    (new TemplatedEmail())
                        ->to($email)
                        ->subject(
                            $translator->trans(
                                'email.verify.subject',
                                [],
                                'messages',
                                $user->getInterfaceLocale(),
                            ),
                        )
                        ->htmlTemplate('registration/confirmation_email.html.twig')
                        ->locale($user->getInterfaceLocale()),
                );
            }
            $this->em->getConnection()->commit();
        } catch (UniqueConstraintViolationException) {
            $this->em->getConnection()->rollBack();
            return $this->reply(['code' => 'EMAIL_ALREADY_REGISTERED'], 409);
        } catch (\Throwable $error) {
            $this->em->getConnection()->rollBack();
            throw $error;
        }
        return $this->reply([
            'code' => $emailChanged ? 'EMAIL_CHANGE_PENDING_VERIFICATION' : 'PASSWORD_UPDATED',
            'requiresLogin' => $emailChanged,
        ]);
    }
}
