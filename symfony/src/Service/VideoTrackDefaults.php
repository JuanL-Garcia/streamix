<?php

/** Normaliza las pistas predeterminadas dentro de una transacción y respeta los ajustes manuales. */

declare(strict_types=1);

namespace App\Service;

use Doctrine\DBAL\Connection;

final class VideoTrackDefaults
{
    public function __construct(private readonly Connection $connection) {}

    public function normalize(int $sourceId): void
    {
        // El bloqueo de las pistas solo protege la normalización dentro de una transacción.
        if (!$this->connection->isTransactionActive()) {
            throw new \LogicException('Track defaults require a transaction.');
        }

        foreach (['audio', 'subtitle'] as $type) {
            $tracks = $this->connection->fetchAllAssociative(
                <<<'SQL'
                SELECT id, metadata_overrides
                FROM video_track
                WHERE source_id = :source
                  AND type = :type
                  AND is_default = 1
                ORDER BY id
                FOR UPDATE
                SQL
                ,
                ['source' => $sourceId, 'type' => $type],
            );

            if (count($tracks) < 2) {
                continue;
            }

            // Conserva una sola pista predeterminada y da prioridad a la selección manual registrada.
            $winner = $tracks[0]['id'];

            foreach ($tracks as $track) {
                $overrides = json_decode(
                    $track['metadata_overrides'] ?? '{}',
                    true,
                    32,
                    JSON_THROW_ON_ERROR,
                );

                if (array_key_exists('isDefault', $overrides)) {
                    $winner = $track['id'];
                    break;
                }
            }

            $this->connection->executeStatement(
                <<<'SQL'
                UPDATE video_track
                SET is_default = 0, updated_at = CURRENT_TIMESTAMP
                WHERE source_id = :source
                  AND type = :type
                  AND is_default = 1
                  AND id <> :winner
                SQL
                ,
                [
                    'source' => $sourceId,
                    'type' => $type,
                    'winner' => $winner,
                ],
            );
        }
    }
}
