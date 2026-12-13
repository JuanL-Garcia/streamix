<?php

/** Vincula cada token JWT a una sesión persistida y conserva sus datos de vencimiento. */

namespace App\Service;

use App\Entity\User;
use App\Entity\UserSession;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Component\HttpFoundation\Request;

class UserSessionTokenService
{
    public const SESSION_TTL_SECONDS = 3600;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private JWTTokenManagerInterface $jwtTokenManager,
    ) {}

    public function createLoginSession(User $user, Request $request): array
    {
        // Al alcanzar el límite actual se desactivan las sesiones anteriores antes de crear la nueva.
        if ($this->countActiveSessions($user) >= 2) {
            $this->deactivateActiveSessions($user);
        }

        $now = new \DateTimeImmutable();
        $session = new UserSession();
        $session->setUser($user);
        $session->setSessionToken('pending');
        $session->setDeviceName($request->headers->get('X-Device-Name', 'Unknown Device'));
        $session->setDeviceType($request->headers->get('X-Device-Type', 'Unknown Type'));
        $session->setDeviceId($request->headers->get('X-Device-Id'));
        $session->setPlatform($request->headers->get('X-Platform'));
        $session->setAppVersion($request->headers->get('X-App-Version'));
        $session->setClientTimezone($request->headers->get('X-Client-Timezone'));
        $session->setIpAddress($request->getClientIp());
        $session->setUserAgent($request->headers->get('User-Agent', 'Unknown User Agent'));
        $session->setLastActivity($now);
        $session->setCreatedAt($now);
        $session->setExpiresAt($now->modify('+' . self::SESSION_TTL_SECONDS . ' seconds'));
        $session->setIsActive(true);

        $this->entityManager->persist($session);
        $this->entityManager->flush();

        return $this->issueToken($session);
    }

    public function refreshSession(UserSession $session): array
    {
        $now = new \DateTimeImmutable();
        $session->setLastActivity($now);
        $session->setExpiresAt($now->modify('+' . self::SESSION_TTL_SECONDS . ' seconds'));
        $session->setIsActive(true);

        return $this->issueToken($session);
    }

    public function findActiveSessionById(int $sessionId): ?UserSession
    {
        $session = $this->entityManager->getRepository(UserSession::class)->find($sessionId);

        if (!$session || !$session->isActive()) {
            return null;
        }

        if ($session->getExpiresAt() <= new \DateTimeImmutable()) {
            $session->setIsActive(false);
            $this->entityManager->flush();

            return null;
        }

        return $session;
    }

    public function touchSession(UserSession $session): void
    {
        $session->setLastActivity(new \DateTimeImmutable());
        $this->entityManager->flush();
    }

    private function issueToken(UserSession $session): array
    {
        // El identificador persistido permite revocar el acceso aunque el JWT todavía no haya vencido.
        $token = $this->jwtTokenManager->createFromPayload($session->getUser(), [
            'sid' => $session->getId(),
        ]);

        $session->setSessionToken($token);
        $this->entityManager->flush();

        return [
            'token' => $token,
            'expires_in' => self::SESSION_TTL_SECONDS,
            'session' => [
                'id' => $session->getId(),
                'expiresAt' => $session->getExpiresAt()?->format(\DateTimeInterface::ATOM),
            ],
        ];
    }

    private function countActiveSessions(User $user): int
    {
        return (int) $this->entityManager
            ->getRepository(UserSession::class)
            ->createQueryBuilder('s')
            ->select('COUNT(s.id)')
            ->where('s.user = :user')
            ->andWhere('s.isActive = 1')
            ->andWhere('s.expiresAt > :now')
            ->setParameter('user', $user)
            ->setParameter('now', new \DateTimeImmutable())
            ->getQuery()
            ->getSingleScalarResult();
    }

    private function deactivateActiveSessions(User $user): void
    {
        $this->entityManager
            ->createQueryBuilder()
            ->update(UserSession::class, 's')
            ->set('s.isActive', ':inactive')
            ->where('s.user = :user')
            ->andWhere('s.isActive = 1')
            ->setParameter('inactive', false)
            ->setParameter('user', $user)
            ->getQuery()
            ->execute();
    }
}
