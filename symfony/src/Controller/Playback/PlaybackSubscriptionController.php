<?php

/** Emite la autorización de suscripción a los eventos privados de progreso del usuario. */

declare(strict_types=1);

namespace App\Controller\Playback;

use App\Entity\User;
use App\Service\ApiResponseService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mercure\Jwt\TokenFactoryInterface;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class PlaybackSubscriptionController extends AbstractController
{
    private const COOKIE_NAME = 'mercureAuthorization';
    private const COOKIE_PATH = '/.well-known/mercure';
    private const LIFETIME_SECONDS = 300;

    public function __construct(
        #[Autowire(service: 'app.playback.subscriber_jwt_factory')]
        private readonly TokenFactoryInterface $tokenFactory,
        private readonly ApiResponseService $response,
    ) {}

    public function create(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->response->unauthorized();
        }

        $now = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        $expiresAt = $now->modify(sprintf('+%d seconds', self::LIFETIME_SECONDS));

        $topic = sprintf('urn:user:%d:playback', $user->getId());

        $jwt = $this->tokenFactory->create(
            [$topic],
            [],
            [
                'sub' => (string) $user->getId(),
                'iat' => $now,
                'exp' => $expiresAt,
            ],
        );

        $response = $this->response->ok([
            'hubUrl' => self::COOKIE_PATH,
            'topic' => $topic,
            'expiresAt' => $expiresAt->format(\DateTimeInterface::ATOM),
            'renewAfterSeconds' => 240,
        ]);

        $response->headers->setCookie(
            Cookie::create(self::COOKIE_NAME)
                ->withValue($jwt)
                ->withExpires($expiresAt)
                ->withPath(self::COOKIE_PATH)
                ->withSecure($request->isSecure())
                ->withHttpOnly(true)
                ->withSameSite(Cookie::SAMESITE_STRICT),
        );

        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
