<?php
declare(strict_types=1);
namespace App\Controller\Admin;
use App\Service\{ApiResponseService, LocaleResolver, MediaProgressStore, MediaJobRetry};
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\{JsonResponse, Request};

final class ProcessingQueueController extends AbstractController
{
    public function list(Request $request, Connection $db, LocaleResolver $locales, ApiResponseService $api, MediaProgressStore $progress): JsonResponse
    {
        $this->denyAccessUnlessGranted('ROLE_ADMIN');
        $page = filter_var($request->query->get('page', '1'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 1000000]]);
        $limit = filter_var($request->query->get('limit', '20'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 50]]);
        $filters = ['all' => [], 'pending' => ['uploaded','pending','retry'], 'running' => ['running','probing'],
            'completed' => ['succeeded'], 'analyzed' => ['probed','ready'], 'failed' => ['failed','probe_failed']];
        $filter = $request->query->get('status', 'all');
        if ($page === false || $limit === false || !is_string($filter) || !isset($filters[$filter])) return $api->badRequest();
        $where = $filter === 'all' ? '' : " WHERE q.status IN ('".implode("','", $filters[$filter])."') ";
        // Elegir la ejecución más reciente ANTES de aplicar las 24 h. Un fallo antiguo no revive al reintentarse.
        $jobs = <<<'SQL'
SELECT CONCAT('job:', j.public_id) AS id, j.source_public_id AS sourcePublicId,
 j.video_public_id AS videoPublicId, vs.original_filename AS filename,
 j.stage, j.status, j.updated_at AS updatedAt, j.logicalCreatedAt AS createdAt,
 v.id AS videoId, j.attempts, j.track_id AS trackId, j.error_code AS errorCode,
 JSON_UNQUOTE(JSON_EXTRACT(j.output_metadata, '$.warningCode')) AS warningCode,
 j.available_at AS availableAt, j.heartbeat_at AS heartbeatAt, j.locked_until AS lockedUntil, j.claim_token AS claimToken,
 vs.duration_seconds AS durationSeconds,
 CASE WHEN j.status IN ('pending','running','retry') THEN 1 ELSE 0 END AS active
FROM (
 SELECT raw_job.*,
 ROW_NUMBER() OVER (PARTITION BY source_public_id, stage, COALESCE(track_id,0),
   COALESCE(JSON_UNQUOTE(JSON_EXTRACT(input_metadata,'$.generation')), public_id)
   ORDER BY created_at DESC, id DESC) AS executionRank,
 MIN(created_at) OVER (PARTITION BY source_public_id, stage, COALESCE(track_id,0),
   COALESCE(JSON_UNQUOTE(JSON_EXTRACT(input_metadata,'$.generation')), public_id)) AS logicalCreatedAt
 FROM media_job raw_job
) j
LEFT JOIN video_source vs ON vs.public_id = j.source_public_id
LEFT JOIN video v ON v.public_id = j.video_public_id
WHERE j.executionRank = 1 AND
 (j.status IN ('pending','running','retry') OR
  (j.status IN ('succeeded','failed') AND j.updated_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 24 HOUR)))
SQL;
        $sources = <<<'SQL'
SELECT CONCAT('source:', vs.public_id) AS id, vs.public_id AS sourcePublicId,
 v.public_id AS videoPublicId, vs.original_filename AS filename, 'probe' AS stage,
 CASE WHEN vs.status = 'ready' THEN 'probed' ELSE vs.status END AS status,
 vs.updated_at AS updatedAt, vs.created_at AS createdAt, v.id AS videoId,
 vs.attempts, NULL AS trackId, vs.error_code AS errorCode, NULL AS warningCode, NULL AS availableAt, NULL AS heartbeatAt,
 vs.locked_until AS lockedUntil, NULL AS claimToken, vs.duration_seconds AS durationSeconds,
 CASE WHEN vs.status IN ('uploaded','probing') THEN 1 ELSE 0 END AS active
FROM video_source vs JOIN video v ON v.id = vs.video_id
WHERE (v.current_source_id = vs.id OR
 vs.version = (SELECT MAX(latest.version) FROM video_source latest WHERE latest.video_id = vs.video_id))
AND (vs.status IN ('uploaded','probing') OR
 (vs.status IN ('probed','ready','probe_failed') AND vs.updated_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 24 HOUR)))
SQL;
        $union = $sources.' UNION ALL '.$jobs;
        $locale = $locales->fromRequest($request);
        $fallback = $locales->getDefaultLocale();
        [$counts, $rows, $now, $offsetSeconds] = $db->transactional(function () use ($db, $union, $locale, $fallback, $limit, $page, $where) {
            $counts = $db->fetchAllAssociative('SELECT stage, status, COUNT(*) AS amount FROM ('.$union.') q GROUP BY stage,status');
            $sql = <<<'SQL'
SELECT q.*, COALESCE(vt.title, vd.title) AS title, s.series_id AS seriesId,
 track.locale AS trackLocale, track.codec AS trackCodec, COALESCE(NULLIF(v.thumbnail, ''), NULLIF(s.poster, ''), series.poster) AS image,
 CASE WHEN q.status IN ('pending','retry','uploaded') THEN 'waiting'
      WHEN q.active = 0 THEN 'none'
      WHEN q.lockedUntil IS NULL OR q.lockedUntil <= CURRENT_TIMESTAMP THEN 'expired'
      WHEN q.heartbeatAt IS NULL THEN 'lease'
      WHEN q.heartbeatAt < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 45 SECOND) THEN 'stale'
      ELSE 'active' END AS workerSignal
FROM (%s) q
LEFT JOIN video v ON v.id = q.videoId
LEFT JOIN season s ON s.id = v.season_id
LEFT JOIN series ON series.id = s.series_id
LEFT JOIN video_track track ON track.id = q.trackId
LEFT JOIN video_translation vt ON vt.video_id = v.id AND vt.locale = :locale
LEFT JOIN video_translation vd ON vd.video_id = v.id AND vd.locale = :fallback
ORDER BY q.active DESC, q.updatedAt DESC, q.id ASC
SQL;
            $rows = $db->fetchAllAssociative(str_replace('ORDER BY q.active', $where.' ORDER BY q.active', sprintf($sql, $union)).' LIMIT '.$limit.' OFFSET '.(($page - 1) * $limit), ['locale' => $locale, 'fallback' => $fallback]);
            return [$counts, $rows, $db->fetchOne('SELECT CURRENT_TIMESTAMP'), (int) $db->fetchOne('SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP, CURRENT_TIMESTAMP)')];
        });
        $summary = ['total' => 0, 'byType' => ['video' => 0,'audio' => 0,'subtitle' => 0,'other' => 0],
            'byStatus' => ['pending' => 0,'running' => 0,'completed' => 0,'analyzed' => 0,'failed' => 0],
            'preparation' => ['total' => 0,'completed' => 0]];
        foreach ($counts as $group) {
            $n = (int) $group['amount'];
            $type = match ($group['stage']) { 'prepare_video' => 'video', 'prepare_audio' => 'audio', 'prepare_subtitle' => 'subtitle', default => 'other' };
            $status = match ($group['status']) { 'uploaded','pending','retry' => 'pending', 'running','probing' => 'running', 'succeeded' => 'completed', 'probed','ready' => 'analyzed', default => 'failed' };
            $summary['total'] += $n; $summary['byType'][$type] += $n; $summary['byStatus'][$status] += $n;
            if ($type !== 'other') { $summary['preparation']['total'] += $n; if ($status === 'completed') $summary['preparation']['completed'] += $n; }
        }
        $zone = new \DateTimeZone(sprintf('%s%02d:%02d', $offsetSeconds < 0 ? '-' : '+', intdiv(abs($offsetSeconds), 3600), intdiv(abs($offsetSeconds) % 3600, 60)));
        $date = static fn($value) => $value === null ? null : (new \DateTimeImmutable($value, $zone))->format(DATE_ATOM);
        $data = array_map(static function ($row) use ($progress, $date) {
            $snapshot = $row['status'] === 'running' ? $progress->read(substr($row['id'], 4), $row['claimToken']) : null;
            $seconds = is_numeric($snapshot['outTimeSeconds'] ?? null) ? max(0, (float) $snapshot['outTimeSeconds']) : null;
            $duration = (float) ($row['durationSeconds'] ?? 0);
            $percent = $row['status'] === 'succeeded' ? 100 :
                ($seconds !== null && $duration > 0 ? min(99, max(0, (int) floor($seconds / $duration * 100))) : null);
            return [
                'id' => $row['id'], 'sourcePublicId' => $row['sourcePublicId'], 'videoPublicId' => $row['videoPublicId'],
                'image' => $row['image'], 'filename' => $row['filename'], 'title' => $row['title'], 'stage' => $row['stage'], 'status' => $row['status'],
                'createdAt' => $date($row['createdAt']), 'updatedAt' => $date($row['updatedAt']),
                'availableAt' => $date($row['availableAt']), 'heartbeatAt' => $date($row['heartbeatAt']), 'lockedUntil' => $date($row['lockedUntil']), 'workerSignal' => $row['workerSignal'],
                'progress' => ['percent' => $percent, 'phase' => $snapshot['phase'] ?? null,
                    'lastAdvanceAt' => $snapshot['lastAdvanceAt'] ?? null, 'reportedAt' => $snapshot['reportedAt'] ?? null],
                'attempts' => (int) $row['attempts'], 'active' => (bool) $row['active'],
                'warningCode' => $row['warningCode'], 'errorCode' => $row['errorCode'], 'trackLocale' => $row['trackLocale'], 'trackCodec' => $row['trackCodec'],
                'canRecover' => str_starts_with($row['id'], 'job:') && $row['status'] === 'running' && $row['workerSignal'] === 'expired' && isset(\App\Service\MediaJobWriter::EVENTS[$row['stage']]),
                'canRetry' => str_starts_with($row['id'], 'job:') && $row['status'] === 'failed'
                    && in_array($row['stage'], MediaJobRetry::STAGES, true)
                    && ($row['stage'] !== 'prepare_subtitle' || in_array($row['trackCodec'], MediaJobRetry::SUBTITLE_CODECS, true)),
                'seriesId' => $row['seriesId'] !== null ? (int) $row['seriesId'] : null,
            ];
        }, $rows);
        $filteredTotal = $filter === 'all' ? $summary['total'] : $summary['byStatus'][$filter];
        $response = $api->ok($data, 'success.ok', ['page' => $page,'limit' => $limit,'total' => $filteredTotal,'pages' => (int) ceil($filteredTotal / $limit)]);
        $response->setData([...json_decode($response->getContent(), true, 512, JSON_THROW_ON_ERROR), 'summary' => $summary, 'serverTime' => $date($now)]);
        $response->headers->set('Cache-Control', 'private, no-store');
        return $response;
    }
}
