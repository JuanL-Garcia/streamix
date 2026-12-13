<?php

/** Gestiona las pistas administrativas y la carga validada de subtítulos de una fuente. */

declare(strict_types=1);

namespace App\Controller\Videos;

use App\DTO\Videos\CreateExternalSubtitleDTO;
use App\DTO\Videos\UpdateVideoTrackDTO;
use App\Entity\OutboxEvent;
use App\Exception\ApiException;
use App\Service\ApiResponseService;
use App\Service\VideoSourceStorage;
use App\Service\VideoTrackAdminService;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;

final class VideoTrackController extends AbstractController
{
    public function __construct(
        private readonly VideoTrackAdminService $tracks,
        private readonly VideoSourceStorage $storage,
        private readonly ApiResponseService $response,
        private readonly LoggerInterface $logger,
    ) {}

    public function list(string $sourcePublicId): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        return $this->response->ok($this->tracks->list($sourcePublicId));
    }

    public function update(string $sourcePublicId, int $trackId, Request $request): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $this->requireContentType($request, 'application/json');

        try {
            $body = json_decode($request->getContent(), false, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new ApiException(400, 'video_track.invalid_fields');
        }

        if (!($body instanceof \stdClass)) {
            throw new ApiException(400, 'video_track.invalid_fields');
        }

        $dto = UpdateVideoTrackDTO::fromArray((array) $body);

        return $this->response->ok($this->tracks->update($sourcePublicId, $trackId, $dto));
    }

    public function uploadSubtitle(string $sourcePublicId, Request $request): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $this->requireContentType($request, 'multipart/form-data');

        $postMax = ini_parse_quantity((string) ini_get('post_max_size'));
        $contentLength = (int) $request->server->get('CONTENT_LENGTH', 0);

        if ($postMax > 0 && $contentLength > $postMax) {
            throw new ApiException(413, 'video_track.invalid_file');
        }

        if (array_diff(array_keys($request->files->all()), ['file']) !== []) {
            throw new ApiException(400, 'video_track.invalid_fields');
        }

        $dto = CreateExternalSubtitleDTO::fromUpload(
            $request->files->get('file'),
            $request->request->all(),
        );

        $storageId = (new OutboxEvent())->getPublicId();
        $stored = $this->storage->store($dto->file, $storageId);
        $commitMayHaveRun = false;

        try {
            $track = $this->tracks->createExternal(
                $sourcePublicId,
                $dto->metadata,
                $stored['storageKey'],
                $dto->codec,
                $commitMayHaveRun,
            );
        } catch (\Throwable $exception) {
            if (!$commitMayHaveRun) {
                $this->storage->discardSafely($stored['storageKey']);
            } else {
                $this->logger->error('Subtitle retained after uncertain transaction outcome.', [
                    'storageId' => $storageId,
                ]);
            }

            throw $exception;
        }

        return $this->response->created('success.created', $track);
    }

    private function requireContentType(Request $request, string $expected): void
    {
        $actual = strtolower(trim(explode(';', $request->headers->get('Content-Type', ''))[0]));

        if ($actual !== $expected) {
            throw new ApiException(415, 'video_track.unsupported_content_type');
        }
    }
}
