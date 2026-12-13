<?php

/** Delega la recuperación administrativa de procesos y devuelve su resultado. */

declare(strict_types=1);
namespace App\Controller\Admin;
use App\Service\{ApiResponseService, MediaJobCoordinator, MediaJobWriter};
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
final class RecoverProcessingController extends AbstractController
{
    public function recover(
        string $id,
        Connection $db,
        MediaJobCoordinator $coordinator,
        ApiResponseService $api,
    ): JsonResponse {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $job = $db->fetchAssociative('SELECT stage FROM media_job WHERE public_id = ?', [$id]);
        if (!$job) {
            $response = $api->notFound('media.job_not_found');
        } elseif (
            !isset(MediaJobWriter::EVENTS[$job['stage']]) ||
            !$coordinator->recoverExpired($id)
        ) {
            $response = $api->conflict('media.recovery_conflict');
        } else {
            $status = $db->fetchOne('SELECT status FROM media_job WHERE public_id = ?', [$id]);
            $response = $api->ok(['jobPublicId' => $id, 'status' => $status]);
        }
        $response->headers->set('Cache-Control', 'private, no-store');
        return $response;
    }
}
