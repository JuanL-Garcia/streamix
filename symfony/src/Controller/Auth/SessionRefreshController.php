<?php

/** Renueva la sesión autenticada conservando la validación del token y su vencimiento. */

namespace App\Controller\Auth;

use App\Service\UserSessionTokenService;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;

class SessionRefreshController extends AbstractController
{
    public function __invoke(
        Request $request,
        JWTTokenManagerInterface $jwtTokenManager,
        UserSessionTokenService $sessionTokenService,
    ): JsonResponse {
        $authorization = $request->headers->get('Authorization', '');

        if (!str_starts_with($authorization, 'Bearer ')) {
            return $this->json(['error' => 'Missing bearer token'], 401);
        }

        $payload = $jwtTokenManager->parse(substr($authorization, 7));
        $sessionId = isset($payload['sid']) ? (int) $payload['sid'] : null;

        if (!$sessionId) {
            return $this->json(['error' => 'Invalid session token'], 401);
        }

        $session = $sessionTokenService->findActiveSessionById($sessionId);

        if (!$session) {
            return $this->json(['error' => 'Session expired or inactive'], 401);
        }

        return $this->json($sessionTokenService->refreshSession($session));
    }
}
