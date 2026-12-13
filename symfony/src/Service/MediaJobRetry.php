<?php
declare(strict_types=1);
namespace App\Service;

use App\Entity\MediaJob;
use Doctrine\DBAL\Connection;

final class MediaJobRetry
{
    public const STAGES = ['prepare_video', 'prepare_audio', 'prepare_subtitle'];
    public const SUBTITLE_CODECS = ['subrip', 'ass', 'ssa', 'webvtt', 'mov_text', 'text'];
    public function __construct(private readonly Connection $db, private readonly MediaJobWriter $writer) {}

    public function retry(string $publicId): string
    {
        return $this->db->transactional(function () use ($publicId): string {
            $hint = $this->db->fetchAssociative('SELECT video_public_id, source_public_id FROM media_job WHERE public_id = ?', [$publicId]);
            if (!$hint) throw new \OutOfBoundsException('media.job_not_found');
            // Mismo orden de bloqueo que el coordinador y la retirada.
            $video = $this->db->fetchAssociative('SELECT id, current_source_id FROM video WHERE public_id = ? FOR UPDATE', [$hint['video_public_id']]);
            $source = $this->db->fetchAssociative('SELECT * FROM video_source WHERE public_id = ? FOR UPDATE', [$hint['source_public_id']]);
            $job = $this->db->fetchAssociative('SELECT * FROM media_job WHERE public_id = ? FOR UPDATE', [$publicId]);
            if (!$job || !$source || !$video || $job['status'] !== 'failed' || !in_array($job['stage'], self::STAGES, true))
                throw new \DomainException('media.retry_conflict');
            $input = json_decode($job['input_metadata'], true, 64, JSON_THROW_ON_ERROR);
            if ((int) $source['video_id'] !== (int) $video['id'] ||
                !in_array($source['status'], ['probed', 'ready'], true) ||
                ($input['generation'] ?? null) !== $source['processing_generation'])
                throw new \DomainException('media.retry_conflict');
            $latest = (int) $this->db->fetchOne('SELECT MAX(version) FROM video_source WHERE video_id = ?', [$video['id']]);
            if ((int) $source['version'] !== $latest && (int) $video['current_source_id'] !== (int) $source['id'])
                throw new \DomainException('media.retry_conflict');
            if ($job['track_id'] !== null) {
                $track = $this->db->fetchAssociative('SELECT * FROM video_track WHERE id = ? FOR UPDATE', [$job['track_id']]);
                if (!$track || (int) $track['source_id'] !== (int) $source['id'] ||
                    (int) $track['video_id'] !== (int) $video['id'] ||
                    in_array($track['processing_status'], ['ready', 'missing', 'retired'], true))
                    throw new \DomainException('media.retry_conflict');
            }
            if ($job['stage'] === 'prepare_subtitle' && !in_array($input['codec'] ?? null,
                ($input['origin'] ?? '') === 'external' ? ['subrip', 'webvtt'] : self::SUBTITLE_CODECS, true))
                throw new \DomainException('media.subtitle_codec_unsupported');
            // Un nuevo intento de esta misma etapa/pista ya encolado o terminado impide duplicados.
            $others = $this->db->fetchFirstColumn(
                "SELECT input_metadata FROM media_job WHERE source_public_id = ? AND stage = ?
                 AND track_id <=> ? AND status IN ('pending','running','retry','succeeded') FOR UPDATE",
                [$job['source_public_id'], $job['stage'], $job['track_id']]
            );
            foreach ($others as $metadata) {
                if ((json_decode($metadata, true, 64, JSON_THROW_ON_ERROR)['generation'] ?? null) === $input['generation'])
                    throw new \DomainException('media.retry_conflict');
            }
            // Conserva el historial y presupuesto de reintentos automáticos de cada ejecución.
            $newId = (new MediaJob())->getPublicId();
            $this->db->insert('media_job', [
                'public_id' => $newId, 'source_public_id' => $job['source_public_id'],
                'video_public_id' => $job['video_public_id'], 'track_id' => $job['track_id'],
                'stage' => $job['stage'], 'status' => 'pending', 'input_metadata' => $job['input_metadata'],
                'deduplication_key' => $input['generation'].':manual:'.$newId, 'attempts' => 0,
                'created_at' => date('Y-m-d H:i:s'), 'updated_at' => date('Y-m-d H:i:s'),
            ]);
            $this->writer->dispatch($newId, $job['source_public_id'], $job['stage'], 0);
            return $newId;
        });
    }
}
