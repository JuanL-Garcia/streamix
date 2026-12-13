<?php

declare(strict_types = 1);

namespace App\Service;

use App\Entity\MediaJob;
use Doctrine\DBAL\Connection;

final class VideoSourceRetirement
{
    public function __construct(
        private readonly Connection $db,
        private readonly MediaJobWriter $jobs,
    ) {
    }

    public function retire(string $sourcePublicId): ?string
    {
        return $this->db->transactional(function () use (
            $sourcePublicId
        ): ?string {
            $videoId = $this->db->fetchOne(
                'SELECT video_id FROM video_source WHERE public_id = ?',
                [$sourcePublicId]
            );

            if ($videoId === false) {
                return null;
            }

            $video = $this->db->fetchAssociative(
                'SELECT id, public_id
                 FROM video WHERE id = ? FOR UPDATE',
                [$videoId]
            );

            $source = $this->db->fetchAssociative(
                'SELECT id, video_id, storage_key
                 FROM video_source
                 WHERE public_id = ?
                 FOR UPDATE',
                [$sourcePublicId]
            );

            if ($source === false) {
                return null;
            }

            if (
                $video === false
                || (int) $source['video_id'] !== (int) $video['id']
            ) {
                throw new \LogicException('media.source_identity_mismatch');
            }

            $externalKeys = $this->db->fetchFirstColumn(
                "SELECT original_storage_key
                 FROM video_track
                 WHERE source_id = ?
                   AND origin = 'external'
                   AND original_storage_key IS NOT NULL
                 FOR UPDATE",
                [$source['id']]
            );

            $this->db->executeStatement(
                'UPDATE video
                 SET current_source_id = NULL,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ? AND current_source_id = ?',
                [$videoId, $source['id']]
            );

            $this->db->executeStatement(
                "UPDATE media_job
                 SET status = 'cancelled',
                     claim_token = NULL,
                     locked_until = NULL,
                     finished_at = CURRENT_TIMESTAMP,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE source_public_id = ?
                   AND status IN ('pending', 'running', 'retry')",
                [$sourcePublicId]
            );

            $this->db->executeStatement(
                "UPDATE video_track
                 SET processing_status = 'retired',
                     playback_storage_key = NULL,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE source_id = ?",
                [$source['id']]
            );

            $generation = (new MediaJob())->getPublicId();

            $jobPublicId = $this->jobs->create(
                $sourcePublicId,
                $video['public_id'],
                $generation,
                'cleanup_source',
                null,
                [
                    'cleanupAuthorized' => true,
                    'originalStorageKeys' => array_values(array_unique([
                        $source['storage_key'],
                        ...$externalKeys,
                    ])),
                ]
            );

            // Las pistas quedan desvinculadas por la FK existente,
            // pero permanecen retiradas de reproducción.
            $this->db->delete('video_source', ['id' => $source['id']]);

            return $jobPublicId;
        });
    }

    /**
     * Retira todas las fuentes de un video dentro de la transacción
     * que posteriormente eliminará su contenido.
     */
    public function retireForVideo(int $videoId): void
    {
        if (!$this->db->isTransactionActive()) {
            throw new \LogicException(
                'Video retirement requires an existing transaction.'
            );
        }

        // Mismo orden de bloqueo que los trabajadores: video → fuentes.
        $exists = $this->db->fetchOne(
            'SELECT id
            FROM video
            WHERE id = ?
            FOR UPDATE',
            [$videoId]
        );

        if ($exists === false) {
            return;
        }

        $sourcePublicIds = $this->db->fetchFirstColumn(
            'SELECT public_id
            FROM video_source
            WHERE video_id = ?
            ORDER BY id
            FOR UPDATE',
            [$videoId]
        );

        foreach ($sourcePublicIds as $sourcePublicId) {
            $this->retire($sourcePublicId);
        }
    }
}