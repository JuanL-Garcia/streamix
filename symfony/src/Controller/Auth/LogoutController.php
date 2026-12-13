<?php

declare(strict_types = 1);

namespace App\Controller\Auth;

use App\Entity\User;
use App\Service\UserSessionTokenService;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Exception\JWTDecodeFailureException;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Contracts\Translation\TranslatorInterface;

final class LogoutController extends AbstractController
{
    public function __construct(
        private readonly TranslatorInterface $translator,
    ) {
    }

    public function __invoke(
        Request $request,
        #[CurrentUser] ?User $user,
        JWTTokenManagerInterface $jwtTokenManager,
        UserSessionTokenService $sessionTokenService,
        EntityManagerInterface $entityManager,
    ): Response {
        // El firewall protege esta ruta. Esta comprobación es adicional.
        if ($user === null) {
            return $this->unauthorized($request);
        }

        $authorization = $request->headers->get('Authorization', '');

        if (!str_starts_with($authorization, 'Bearer ')) {
            return $this->unauthorized($request);
        }

        try {
            $payload = $jwtTokenManager->parse(
                substr($authorization, 7),
            );
        } catch (JWTDecodeFailureException) {
            return $this->unauthorized($request);
        }

        $sessionId = $payload['sid'] ?? null;

        if (!is_int($sessionId) || $sessionId <= 0) {
            return $this->unauthorized($request);
        }

        $session = $sessionTokenService->findActiveSessionById(
            $sessionId,
        );

        if (
            $session === null
            || $session->getUser()?->getId() !== $user->getId()
        ) {
            return $this->unauthorized($request);
        }

        // No elimina el historial ni cierra otras sesiones del usuario.
        $session->setIsActive(false);
        $entityManager->flush();

        $response = new Response(
            null,
            Response::HTTP_NO_CONTENT,
        );

        $response->headers->set(
            'Cache-Control',
            'private, no-store',
        );

        // Mismo nombre, dominio y path que la cookie de suscripción.
        $response->headers->setCookie(
            Cookie::create('mercureAuthorization')
                ->withValue('')
                ->withExpires(new \DateTimeImmutable('@1'))
                ->withPath('/.well-known/mercure')
                ->withSecure($request->isSecure())
                ->withHttpOnly(true)
                ->withSameSite(Cookie::SAMESITE_STRICT),
        );

        return $response;
    }

    private function unauthorized(Request $request): JsonResponse {
        $message = $this->translator->trans(
            'error.unauthorized',
            [],
            'messages',
            $request->getLocale(),
        );

        return $this->json(
            [
                'code'    => 'UNAUTHORIZED',
                'message' => $message,
                'error'   => $message,
            ],
            Response::HTTP_UNAUTHORIZED,
            ['Cache-Control' => 'no-store'],
        );
    }
}