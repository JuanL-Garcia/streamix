<?php

declare(strict_types = 1);

namespace App\Service;

use App\Entity\User;
use App\Repository\UserRepository;
use Psr\Cache\CacheItemPoolInterface;

final class PendingVerificationContext
{
    private const LIFETIME_SECONDS = 600;

    public function __construct(
        private readonly CacheItemPoolInterface $cache,
        private readonly EmailMasker $emailMasker,
        private readonly UserRepository $users,
    ) {
    }

    /**
     * Llamar únicamente después de comprobar las credenciales.
     *
     * @return array{
     *     status: string,
     *     username: string,
     *     maskedEmail: string,
     *     contextToken: string,
     *     expiresIn: int
     * }
     */
    public function issue(User $user): array {
        if (
            $user->getId() === null
            || $user->isVerified()
        ) {
            throw new \LogicException(
                'A persisted, unverified account is required.',
            );
        }

        $token = bin2hex(random_bytes(32));

        // El valor utilizado como credencial no se guarda en claro.
        $item = $this->cache->getItem($this->cacheKey($token));

        $item->set([
            'userId' => $user->getId(),
            'fingerprint' => $this->fingerprint($user),
            'expiresAt' => time() + self::LIFETIME_SECONDS,
        ]);

        $item->expiresAfter(self::LIFETIME_SECONDS);

        if (!$this->cache->save($item)) {
            throw new \RuntimeException(
                'Could not store verification context.',
            );
        }

        return [
            'status' => 'unverified',
            'username' => (string) $user->getUsername(),
            'maskedEmail' => $this->emailMasker->mask(
                (string) $user->getEmail(),
            ),
            'contextToken' => $token,
            'expiresIn' => self::LIFETIME_SECONDS,
        ];
    }

    /**
     * Se utilizará al integrar el reenvío contextual.
     */
    public function resolvePendingAccount(string $token): ?User {
        if (preg_match('/\A[a-f0-9]{64}\z/', $token) !== 1) {
            return null;
        }

        $item = $this->cache->getItem($this->cacheKey($token));

        if (!$item->isHit()) {
            return null;
        }

        $data = $item->get();

        if (
            !is_array($data)
            || !isset(
                $data['userId'],
                $data['fingerprint'],
                $data['expiresAt'],
            )
            || !is_int($data['userId'])
            || !is_string($data['fingerprint'])
            || !is_int($data['expiresAt'])
            || $data['expiresAt'] <= time()
        ) {
            $this->cache->deleteItem($this->cacheKey($token));

            return null;
        }

        $user = $this->users->find($data['userId']);

        if (
            $user === null
            || $user->isVerified()
            || !hash_equals(
                $data['fingerprint'],
                $this->fingerprint($user),
            )
        ) {
            $this->cache->deleteItem($this->cacheKey($token));

            return null;
        }

        return $user;
    }

    private function cacheKey(string $token): string
    {
        return 'pending_verification_' . hash('sha256', $token);
    }

    private function fingerprint(User $user): string
    {
        // Invalida el contexto si cambian correo o contraseña.
        return hash(
            'sha256',
            (string) $user->getEmail()
            . "\0"
            . (string) $user->getPassword(),
        );
    }
}