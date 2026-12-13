<?php

/** Entrega manifiestos HLS autorizados y organiza las referencias a las pistas de reproducción. */

declare(strict_types=1);

namespace App\Controller\Playback;

use App\Service\HlsPresentationService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;

final class HlsController extends AbstractController
{
    public function __construct(private readonly HlsPresentationService $hls) {}

    public function master(string $sourcePublicId, string $videoOutputId): Response
    {
        $this->denyAccessUnlessGranted('ROLE_USER');

        return $this->response(
            $this->hls->master($sourcePublicId, $videoOutputId, $this->isGranted('ROLE_ADMIN')),
            'application/vnd.apple.mpegurl',
        );
    }

    public function subtitle(
        string $sourcePublicId,
        string $videoOutputId,
        int $trackId,
        string $outputId,
        string $filename,
    ): Response {
        $this->denyAccessUnlessGranted('ROLE_USER');

        return $this->response(
            $this->hls->subtitle(
                $sourcePublicId,
                $videoOutputId,
                $trackId,
                $outputId,
                $filename,
                $this->isGranted('ROLE_ADMIN'),
            ),
            $filename === 'track.vtt' ? 'text/vtt; charset=utf-8' : 'application/vnd.apple.mpegurl',
        );
    }

    private function response(string $body, string $contentType): Response
    {
        return new Response($body, 200, [
            'Content-Type' => $contentType,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
