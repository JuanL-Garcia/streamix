<?php

declare(strict_types=1);

namespace App\Service;

use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;

/** Source filesystem exclusion + coordinator lock order protect claims and manual retries. */
final class MediaStorageRetention
{
    private const STAGES = ['extract_audio', 'prepare_video', 'prepare_audio', 'prepare_subtitle'];

    public function __construct(
        private readonly Connection $db,
        private readonly MediaPlaybackStorage $storage,
        private readonly LoggerInterface $logger,
    ) {}

    public function releaseConnection(): void
    {
        if (!$this->db->isTransactionActive()) $this->db->close();
    }

    public function candidates(string $after = ''): array
    {
        return $this->db->fetchFirstColumn(
            "SELECT DISTINCT source_public_id FROM media_job
             WHERE source_public_id > ? AND stage IN ('extract_audio','prepare_video','prepare_audio','prepare_subtitle')
               AND (status = 'succeeded' OR (status = 'failed' AND finished_at <= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 24 HOUR)))
             ORDER BY source_public_id LIMIT 100", [$after]
        );
    }

    /** Successful work is eligible immediately; terminal failures get a 24 hour retry window. */
    public function cleanSource(string $sourceId, bool $includeFailures = true, bool $dryRun = false): array
    {
        if ($this->db->isTransactionActive()) throw new \LogicException('Retention requires an independent transaction.');
        try {
            return $this->storage->withSourceLock($sourceId, true, fn () => $this->db->transactional(
                fn () => $this->cleanLocked($sourceId, $includeFailures, $dryRun)
            ));
        } catch (\RuntimeException $e) {
            if ($e->getMessage() !== 'media.source_busy') throw $e;
            return ['workBytes' => 0, 'outputBytes' => 0, 'failedJobs' => 0, 'jobs' => [], 'busy' => true];
        }
    }

    private function cleanLocked(string $sourceId, bool $includeFailures, bool $dryRun): array
    {
        $result = ['workBytes' => 0, 'outputBytes' => 0, 'failedJobs' => 0, 'jobs' => [], 'busy' => false];
        $hint = $this->db->fetchOne('SELECT video_public_id FROM media_job WHERE source_public_id = ? ORDER BY id LIMIT 1', [$sourceId]);
        if ($hint === false) return $result;
        // Identical order to claim/complete/retry/retirement: video, source, jobs, tracks.
        $this->db->fetchOne('SELECT id FROM video WHERE public_id = ? FOR UPDATE', [$hint]);
        $this->db->fetchOne('SELECT id FROM video_source WHERE public_id = ? FOR UPDATE', [$sourceId]);
        $jobs = $this->db->fetchAllAssociative(
            'SELECT *, CASE WHEN finished_at <= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 24 HOUR) THEN 1 ELSE 0 END AS expired
             FROM media_job WHERE source_public_id = ? ORDER BY id FOR UPDATE', [$sourceId]
        );
        foreach ($jobs as $job) {
            if ($job['video_public_id'] !== $hint) throw new \LogicException('media.job_identity_mismatch');
            if (in_array($job['status'], ['pending', 'running', 'retry'], true) || $job['claim_token'] !== null || $job['locked_until'] !== null) {
                $result['busy'] = true;
                return $result;
            }
        }
        // Quiescent sources only: do not make queued Messenger jobs compete with a long
        // filesystem sweep before they can claim their work.
        // Check every published key, including inactive source versions, before touching playback.
        $published = $this->db->fetchFirstColumn('SELECT playback_storage_key FROM video_source WHERE playback_storage_key IS NOT NULL');
        $published = [...$published, ...$this->db->fetchFirstColumn('SELECT playback_storage_key FROM video_track WHERE playback_storage_key IS NOT NULL')];
        $failed = [];
        foreach ($jobs as $job) {
            if ($includeFailures && $job['status'] === 'failed' && (int) $job['expired'] === 1 && in_array($job['stage'], self::STAGES, true)
                && !$this->referenced($sourceId.'/'.$job['public_id'].'/', $published)) {
                $failed[$job['public_id']] = true;
            }
        }
        // An extracted audio file is an input, not disposable output, until its consumer is done.
        // Validate all metadata before deleting anything in this source.
        $needed = [];
        foreach ($jobs as $job) {
            $input = json_decode($job['input_metadata'], true, 64, JSON_THROW_ON_ERROR);
            if (!is_array($input)) throw new \LogicException('media.invalid_job_metadata');
            if (isset($input['extractedStorageKey']) && $job['status'] !== 'succeeded' && $job['status'] !== 'cancelled' && !isset($failed[$job['public_id']])) {
                if (!is_string($input['extractedStorageKey'])) throw new \LogicException('media.invalid_job_metadata');
                $needed[] = $input['extractedStorageKey'];
            }
        }
        foreach ($jobs as $job) {
            $id = $job['public_id'];
            $deleteRecord = isset($failed[$id]);
            if ((!$deleteRecord && $job['status'] !== 'succeeded') || !in_array($job['stage'], self::STAGES, true)) continue;
            if ($this->referenced($sourceId.'/'.$id.'/', $needed)) continue;
            // Files first; if deletion fails, the record remains and the next sweep can retry.
            $workBytes = $this->storage->purgeJobWork($sourceId, $id, $dryRun);
            $outputBytes = $deleteRecord ? $this->storage->purgeFailedJobOutput($sourceId, $id, $dryRun) : 0;
            if ($deleteRecord && !$dryRun) {
                $this->db->executeStatement("DELETE FROM media_job WHERE id = ? AND status = 'failed'", [$job['id']]);
            }
            $result['workBytes'] += $workBytes;
            $result['outputBytes'] += $outputBytes;
            $result['failedJobs'] += (int) $deleteRecord;
            if ($workBytes > 0 || $outputBytes > 0 || $deleteRecord) {
                $result['jobs'][] = ['jobPublicId' => $id, 'workBytes' => $workBytes, 'outputBytes' => $outputBytes, 'deletedRecord' => $deleteRecord];
            }
        }
        if (!$dryRun && $result['jobs']) $this->logger->info('Media retention completed.', ['sourcePublicId' => $sourceId, ...$result]);
        return $result;
    }

    private function referenced(string $prefix, array $keys): bool
    {
        foreach ($keys as $key) if (is_string($key) && str_starts_with($key, $prefix)) return true;
        return false;
    }
}
