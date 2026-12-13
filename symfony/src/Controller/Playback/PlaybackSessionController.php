<?php

/** Valida las solicitudes de reproducción y delega el guardado de progreso al servicio de sesiones. */

declare(strict_types=1);

namespace App\Controller\Playback;

use App\DTO\Playback\CreatePlaybackSessionDTO;
use App\DTO\Playback\SavePlaybackProgressDTO;
use App\Entity\User;
use App\Exception\ApiException;
use App\Service\ApiResponseService;
use App\Service\PlaybackProgressService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class PlaybackSessionController extends AbstractController
{
    public function __construct(
        private readonly PlaybackProgressService $progress,
        private readonly ApiResponseService $response,
    ) {}

    public function create(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->response->unauthorized();
        }

        $result = $this->progress->createSession(
            $user,
            CreatePlaybackSessionDTO::fromArray($this->body($request)),
            $this->isGranted('ROLE_ADMIN'),
        );

        return $this->privateResponse($this->response->created('success.created', $result));
    }

    public function showProgress(string $videoPublicId, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->response->unauthorized();
        }

        return $this->privateResponse(
            $this->response->ok(
                $this->progress->read($user, $videoPublicId, $this->isGranted('ROLE_ADMIN')),
            ),
        );
    }

    public function saveProgress(
        string $sessionPublicId,
        Request $request,
        #[CurrentUser] ?User $user,
    ): JsonResponse {
        if ($user === null) {
            return $this->response->unauthorized();
        }

        return $this->privateResponse(
            $this->response->ok(
                $this->progress->save(
                    $user,
                    $sessionPublicId,
                    SavePlaybackProgressDTO::fromArray($this->body($request)),
                    $this->isGranted('ROLE_ADMIN'),
                ),
            ),
        );
    }

    private function body(Request $request): array
    {
        $contentType = strtolower(
            trim(explode(';', $request->headers->get('Content-Type', ''))[0]),
        );

        if ($contentType !== 'application/json') {
            throw new ApiException(415, 'playback.json_required');
        }

        try {
            $decoded = json_decode($request->getContent(), false, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new ApiException(400, 'playback.invalid_json');
        }

        if (!($decoded instanceof \stdClass)) {
            throw new ApiException(400, 'playback.invalid_json');
        }

        return (array) $decoded;
    }

    private function privateResponse(JsonResponse $response): JsonResponse
    {
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
