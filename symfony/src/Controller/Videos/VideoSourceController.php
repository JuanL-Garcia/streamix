<?php

declare(strict_types = 1);

namespace App\Controller\Videos;

use App\DTO\Videos\CreateVideoSourceDTO;
use App\Entity\Video;
use App\Entity\VideoSource;
use App\Exception\ApiException;
use App\Repository\VideoRepository;
use App\Service\ApiResponseService;
use App\Service\VideoSourceStorage;
use App\Service\OutboxWriter;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Validator\Exception\ValidationFailedException;
use Symfony\Component\Validator\Validator\ValidatorInterface;

final class VideoSourceController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly VideoRepository $videos,
        private readonly VideoSourceStorage $storage,
        private readonly ValidatorInterface $validator,
        private readonly ApiResponseService $apiResponse,
        private readonly LoggerInterface $logger,
        private readonly OutboxWriter $outbox,
    )
    { }

    public function create(
        string $publicId,
        Request $request,
    ): JsonResponse {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');

        $publicId = strtolower($publicId);
        $video = $this->videos->findOneBy(['publicId' => $publicId]);

        if ($video === null) {
            return $this->apiResponse->notFound();
        }

        $contentType = strtolower(
            explode(
                ';',
                $request->headers->get('Content-Type', ''),
                2
            )[0]
        );

        if (trim($contentType) !== 'multipart/form-data') {
            throw new ApiException(
                415,
                'video_source.multipart_required'
            );
        }

        // PHP puede descartar todos los campos cuando se supera post_max_size.
        $postMaxBytes = ini_parse_quantity(
            (string) ini_get('post_max_size')
        );

        $contentLength = (int) $request->server->get(
            'CONTENT_LENGTH',
            0
        );

        if ($postMaxBytes > 0 && $contentLength > $postMaxBytes) {
            throw new ApiException(
                413,
                'video_source.upload_too_large'
            );
        }

        $file = $request->files->get('file');

        // Rechazar file[] y otras estructuras inesperadas.
        if ($file !== null && !$file instanceof UploadedFile) {
            return $this->apiResponse->badRequest();
        }

        if (
            $file instanceof UploadedFile
            && in_array(
                $file->getError(),
                [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE],
                true
            )
        ) {
            throw new ApiException(
                413,
                'video_source.upload_too_large'
            );
        }

        $dto = new CreateVideoSourceDTO();
        $dto->file = $file;

        $violations = $this->validator->validate($dto);

        if (count($violations) > 0) {
            throw new ValidationFailedException($dto, $violations);
        }

        // NotNull ya lo verificó; conserva una comprobación explícita.
        if (!$file instanceof UploadedFile) {
            return $this->apiResponse->badRequest();
        }

        $source = (new VideoSource())
            ->setOriginalFilename($file->getClientOriginalName())
            ->setStatus('uploaded');

        $stored = $this->storage->store(
            $file,
            $source->getPublicId()
        );

        $source
            ->setStorageKey($stored['storageKey'])
            ->setSizeBytes($stored['sizeBytes'])
            ->setSha256($stored['sha256']);

        /*
         * Si se pierde la conexión al confirmar, el commit puede haber
         * ocurrido aunque PHP reciba una excepción. En ese caso conservamos
         * el archivo para no borrar un original que sí quedó registrado.
         */
        $commitMayHaveRun = false;

        try {
            $this->entityManager->wrapInTransaction(
                function (EntityManagerInterface $em) use (
                    $publicId,
                    $source,
                    &$commitMayHaveRun
                ): void {
                    // Se vuelve a consultar dentro de la transacción.
                    // También cubre que el video haya sido eliminado
                    // mientras se guardaba el archivo.
                    $lockedVideo = $em->createQueryBuilder()
                        ->select('v')
                        ->from(Video::class, 'v')
                        ->where('v.publicId = :publicId')
                        ->setParameter('publicId', $publicId)
                        ->getQuery()
                        ->setLockMode(LockMode::PESSIMISTIC_WRITE)
                        ->getOneOrNullResult();

                    if (!$lockedVideo instanceof Video) {
                        throw $this->createNotFoundException();
                    }

                    $lastVersion = (int) $em->createQueryBuilder()
                        ->select('COALESCE(MAX(s.version), 0)')
                        ->from(VideoSource::class, 's')
                        ->where('s.video = :video')
                        ->setParameter('video', $lockedVideo)
                        ->getQuery()
                        ->getSingleScalarResult();

                    $source
                        ->setVideo($lockedVideo)
                        ->setVersion($lastVersion + 1);

                    $em->persist($source);
                    $em->flush();


                    $this->outbox->enqueue(
                        eventType: 'video_source.probe_requested',
                        destination: 'messenger',
                        aggregateId: $source->getPublicId(),
                        payload: [
                            'sourcePublicId' => $source->getPublicId()
                        ],
                        deduplicationKey: 'probe-initial: '.$source->getPublicId(),
                    );

                    // wrapInTransaction confirma después del callback.
                    $commitMayHaveRun = true;
                }
            );
        } catch (\Throwable $exception) {
            if (!$commitMayHaveRun) {
                $this->storage->discardSafely(
                    $stored['storageKey']
                );
            } else {
                $this->logger->error(
                    'Original retained after uncertain transaction outcome.',
                    [
                        'sourcePublicId' => $source->getPublicId(),
                        'storageKey' => $stored['storageKey'],
                        'exception' => $exception,
                    ]
                );
            }

            throw $exception;
        }

        return $this->apiResponse->created(
            'success.created',
            [
                'publicId'         => $source->getPublicId(),
                'videoPublicId'    => $publicId,
                'version'          => $source->getVersion(),
                'status'           => $source->getStatus(),
                'originalFilename' => $source->getOriginalFilename(),
                'sizeBytes'        => $source->getSizeBytes(),
                'sha256'           => $source->getSha256(),
                'createdAt'        => $source->getCreatedAt()->format(DATE_ATOM),
            ]
        );
    }

    
}