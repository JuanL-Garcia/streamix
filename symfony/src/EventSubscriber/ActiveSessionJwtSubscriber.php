<?php

/** Comprueba que el JWT siga vinculado a una sesión activa antes de aceptar su autenticación. */

namespace App\EventSubscriber;

use App\Service\UserSessionTokenService;
use Lexik\Bundle\JWTAuthenticationBundle\Event\JWTDecodedEvent;
use Lexik\Bundle\JWTAuthenticationBundle\Events;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;

class ActiveSessionJwtSubscriber implements EventSubscriberInterface
{
    public function __construct(private UserSessionTokenService $sessionTokenService) {}

    public function onJwtDecoded(JWTDecodedEvent $event): void
    {
        $payload = $event->getPayload();
        $sessionId = isset($payload['sid']) ? (int) $payload['sid'] : null;

        if (!$sessionId) {
            $event->markAsInvalid();

            return;
        }

        // La firma válida del token no basta si su sesión fue revocada o venció.
        $session = $this->sessionTokenService->findActiveSessionById($sessionId);

        if (!$session) {
            $event->markAsInvalid();

            return;
        }

        // Un token emitido antes de cambiar el correo ya no identifica la cuenta vigente.
        if (($payload['email'] ?? null) !== $session->getUser()?->getEmail()) {
            $event->markAsInvalid();

            return;
        }

        $this->sessionTokenService->touchSession($session);
    }

    public static function getSubscribedEvents(): array
    {
        return [
            Events::JWT_DECODED => 'onJwtDecoded',
        ];
    }
}
