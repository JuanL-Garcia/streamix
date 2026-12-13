<?php

namespace App\Controller\Series;

use App\Entity\Series;
use App\Entity\Season;
use App\Service\ApiResponseService;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Validator\Constraints\Image;
use Symfony\Component\Validator\Validator\ValidatorInterface;

final class SeriesPosterController extends AbstractController
{
    public function __construct(
        private readonly string $posterDirectory,
        private readonly string $publicUrl,
    ) {
    }

    public function upload(
        int $id,
        Request $request,
        ValidatorInterface $validator,
        EntityManagerInterface $entityManager,
        ApiResponseService $api,
        LoggerInterface $logger,
    ): JsonResponse {
        return $this->store(Series::class, $id, $request, $validator, $entityManager, $api, $logger);
    }

    public function uploadSeason(
        int $id,
        Request $request,
        ValidatorInterface $validator,
        EntityManagerInterface $entityManager,
        ApiResponseService $api,
        LoggerInterface $logger,
    ): JsonResponse {
        return $this->store(Season::class, $id, $request, $validator, $entityManager, $api, $logger);
    }

    /** @param class-string<Series|Season> $entityClass */
    private function store(
        string $entityClass,
        int $id,
        Request $request,
        ValidatorInterface $validator,
        EntityManagerInterface $entityManager,
        ApiResponseService $api,
        LoggerInterface $logger,
    ): JsonResponse {
        // ROLE_SUPER_USER hereda ROLE_ADMIN en tu configuración actual.
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $file = $request->files->get('poster');

        if (!$file instanceof UploadedFile || !$file->isValid()) {
            return $this->invalidPoster();
        }

        $violations = $validator->validate($file, new Image(
            maxSize: 5 * 1024 * 1024,
            mimeTypes: [
                'image/jpeg',
                'image/png',
                'image/webp',
            ],
            maxWidth: 6000,
            maxHeight: 6000,
            maxPixels: 20_000_000,
        ));

        if (count($violations) > 0) {
            return $this->invalidPoster();
        }

        // La extensión se obtiene del contenido detectado por Symfony.
        // No utilizamos el nombre ni la extensión enviados por el usuario.
        $extension = match ($file->getMimeType()) {
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => null,
        };

        if ($extension === null) {
            return $this->invalidPoster();
        }

        if (!is_dir($this->posterDirectory)
            || !is_writable($this->posterDirectory)) {
            $logger->error('Poster directory is unavailable.', ['directory' => $this->posterDirectory]);

            return $api->serverError();
        }

        $filename = bin2hex(random_bytes(24)).'.'.$extension;
        $path = $this->posterDirectory.DIRECTORY_SEPARATOR.$filename;

        $posterUrl = rtrim($this->publicUrl, '/')
            .'/uploads/posters/'.$filename;

        $moved = false;
        $commitMayHaveRun = false;

        try {
            $saved = $entityManager->wrapInTransaction(
                function (EntityManagerInterface $em) use (
                    $id,
                    $entityClass,
                    $file,
                    $filename,
                    $posterUrl,
                    &$moved,
                    &$commitMayHaveRun,
                ): bool {
                    // Evita actualizar una serie mientras se elimina.
                    $series = $em->find(
                        $entityClass,
                        $id,
                        LockMode::PESSIMISTIC_WRITE,
                    );

                    if (!$series instanceof Series && !$series instanceof Season) {
                        return false;
                    }

                    $stored = $file->move(
                        $this->posterDirectory,
                        $filename,
                    );

                    $moved = true;

                    if (!chmod($stored->getPathname(), 0644)) {
                        throw new \RuntimeException(
                            'Unable to set poster permissions.',
                        );
                    }

                    $series->setPoster($posterUrl);
                    $series->setUpdatedAt(new \DateTimeImmutable());

                    $em->flush();

                    $commitMayHaveRun = true;

                    return true;
                },
            );
        } catch (\Throwable $exception) {
            // Compensa los fallos normales de almacenamiento/persistencia.
            if (!$commitMayHaveRun && $moved && is_file($path) && !@unlink($path)) {
                $logger->warning(
                    'Unable to remove a failed poster upload.',
                    ['filename' => $filename],
                );
            }

            $logger->error(
                'Unable to save a series poster.',
                ['seriesId' => $id, 'exception' => $exception],
            );

            return $api->serverError();
        }

        if (!$saved) {
            return $api->notFound();
        }

        $response = $api->ok([
            'id' => $id,
            'poster' => $posterUrl,
        ]);

        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }

    private function invalidPoster(): JsonResponse
    {
        return new JsonResponse([
            'code' => 'POSTER_INVALID',
            'errors' => [
                'poster' => ['poster.invalid'],
            ],
        ], 422);
    }
}
