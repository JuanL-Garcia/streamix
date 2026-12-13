<?php

/** Delega los reintentos administrativos y devuelve el resultado con el contrato de la API. */

declare(strict_types=1);
namespace App\Controller\Admin;
use App\Service\{ApiResponseService, MediaJobRetry};
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;

final class RetryProcessingController extends AbstractController
{
    public function retry(string $id, MediaJobRetry $retry, ApiResponseService $api): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        try {
            $newId = $retry->retry($id);
            $response = $api->ok(['jobPublicId' => $newId, 'status' => 'pending']);
        } catch (\OutOfBoundsException) {
            $response = $api->notFound('media.job_not_found');
        } catch (\DomainException $error) {
            $response = $api->conflict($error->getMessage());
        }
        $response->headers->set('Cache-Control', 'private, no-store');
        return $response;
    }
}
