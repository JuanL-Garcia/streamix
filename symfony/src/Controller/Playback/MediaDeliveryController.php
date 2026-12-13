<?php
declare(strict_types = 1);

namespace App\Controller\Playback;

use App\Service\ApiResponseService;
use App\Service\MediaDeliveryService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;

final class MediaDeliveryController extends AbstractController
{
    public function __construct(
        private readonly MediaDeliveryService $delivery,
        private readonly ApiResponseService $apiResponse,
    ){
        // ...
    }

    public function describe(string $videoPublicId): JsonResponse {
        $this->denyAccessUnlessGranted('ROLE_USER');

        $response = $this->apiResponse->ok(
            $this->delivery->describe(
                $videoPublicId,
                $this->isGranted('ROLE_ADMIN')
            )
        );

        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    public function video(
        string $sourcePublicId,
        string $outputId,
        string $filename,
    ): BinaryFileResponse {
        $this->denyAccessUnlessGranted('ROLE_USER');

        return $this->fileResponse(
            $this->delivery->video(
                $sourcePublicId,
                $outputId,
                $filename,
                $this->isGranted('ROLE_ADMIN')
            )
        );
    }

    public function track(
        string $sourcePublicId,
        int $trackId,
        string $outputId,
        string $filename,
    ): BinaryFileResponse {
        $this->denyAccessUnlessGranted('ROLE_USER');

        return $this->fileResponse(
            $this->delivery->track(
                $sourcePublicId,
                $trackId,
                $outputId,
                $filename,
                $this->isGranted('ROLE_ADMIN')
            )
        );
    }

    private function fileResponse(array $file): BinaryFileResponse {
        $response = new BinaryFileResponse(
            file:               $file['path'],
            status:             200,
            headers:            [
                                    'Content-Type' => $file['contentType'],
                                    'X-Content-Type-Options' => 'nosniff',
                                ],
            public:             false,
            contentDisposition: ResponseHeaderBag::DISPOSITION_INLINE,
            autoEtag:           false,
            autoLastModified:   false,
        );

        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}