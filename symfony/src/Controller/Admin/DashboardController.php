<?php

/** Agrupa las estadísticas administrativas para responder a la pantalla inicial. */

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Service\ApiResponseService;
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;

final class DashboardController extends AbstractController
{
    public function show(Connection $db, ApiResponseService $api): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $data = $db->transactional(static function (Connection $db): array {
            $counts = $db->fetchAssociative('SELECT
                (SELECT COUNT(*) FROM user) AS users,
                (SELECT COUNT(*) FROM series) AS titles,
                (SELECT COUNT(*) FROM season) AS seasons,
                (SELECT COUNT(*) FROM video) AS videos');
            $distribution = [0 => 0, 7 => 0, 13 => 0, 17 => 0, 18 => 0];
            $other = 0;
            foreach (
                $db->fetchAllAssociative(
                    'SELECT age_rating, COUNT(*) AS total FROM series GROUP BY age_rating',
                )
                as $row
            ) {
                $age = $row['age_rating'] !== null ? (int) $row['age_rating'] : null;
                if ($age !== null && array_key_exists($age, $distribution)) {
                    $distribution[$age] += (int) $row['total'];
                } else {
                    $other += (int) $row['total'];
                }
            }
            $groups = [];
            foreach ($distribution as $age => $count) {
                $groups[] = ['ageRating' => $age, 'count' => $count];
            }
            if ($other > 0) {
                $groups[] = ['ageRating' => null, 'count' => $other];
            }
            return [
                'totals' => array_map(static fn($value): int => (int) $value, $counts),
                'distribution' => $groups,
            ];
        });
        $response = $api->ok($data);
        $response->headers->set('Cache-Control', 'private, no-store');
        return $response;
    }
}
