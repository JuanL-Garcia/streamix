/** Presenta progreso, advertencias y acciones de un proceso según el estado del servidor. */
import { useState } from 'react'
import { Link } from 'react-router'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import type { ProcessingItem } from '../api/processingApi'
import ProcessingTaskMenu from './ProcessingTaskMenu'
const stages: Record<string, TranslationKey> = {
  probe: 'admin.stageProbe',
  extract_audio: 'admin.stageExtract',
  prepare_video: 'admin.stageVideo',
  prepare_audio: 'admin.stageAudio',
  prepare_subtitle: 'admin.stageSubtitle',
  cleanup_source: 'admin.stageCleanup',
}
const statuses: Record<string, TranslationKey> = {
  uploaded: 'admin.statusUploaded',
  probing: 'admin.statusProbing',
  probed: 'admin.statusProbed',
  probe_failed: 'admin.statusFailed',
  pending: 'admin.statusPending',
  running: 'admin.statusRunning',
  retry: 'admin.statusRetry',
  succeeded: 'admin.statusSucceeded',
  failed: 'admin.statusFailed',
  cancelled: 'admin.statusCancelled',
  ready: 'admin.statusReady',
  deleted: 'admin.statusDeleted',
}
const signals: Record<string, TranslationKey> = {
  waiting: 'admin.processingWaiting',
  active: 'admin.processingWorkerActive',
  lease: 'admin.processingWorkerLease',
  stale: 'admin.processingWorkerStale',
  expired: 'admin.processingWorkerExpired',
}
export default function ProcessingTaskCard({
  row,
  now,
  refresh,
}: {
  row: ProcessingItem
  now?: string
  refresh: () => void
}) {
  const { t, locale, formatDate, formatNumber } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const [brokenImage, setBrokenImage] = useState<string | null>(null)
  const failed = row.status === 'failed' || row.status === 'probe_failed'
  const pending = ['pending', 'uploaded', 'retry'].includes(row.status)
  const percent = failed && row.progress?.percent === 100 ? null : row.progress?.percent
  const name = row.title || row.filename || t('admin.seriesUntitled')
  const signal = row.workerSignal
  const noAdvance =
    signal === 'active' &&
    row.progress?.phase === 'processing' &&
    row.progress.lastAdvanceAt &&
    now &&
    Date.parse(now) - Date.parse(row.progress.lastAdvanceAt) > 120000
  const phase = row.progress?.phase
  const image =
    row.image && /^(https?:\/\/|\/(?!\/))/i.test(row.image) && row.image !== brokenImage
      ? row.image
      : null
  function date(value?: string | null) {
    return value
      ? formatDate(new Date(value), { dateStyle: 'short', timeStyle: 'medium' })
      : t('admin.processingNotReported')
  }
  function relative() {
    if (!now) return date(row.updatedAt)
    const seconds = Math.max(0, Math.floor((Date.parse(now) - Date.parse(row.updatedAt)) / 1000))
    const unit =
      seconds < 60 ? 'second' : seconds < 3600 ? 'minute' : seconds < 86400 ? 'hour' : 'day'
    const amount = Math.floor(
      seconds / (unit === 'day' ? 86400 : unit === 'hour' ? 3600 : unit === 'minute' ? 60 : 1),
    )
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-amount, unit)
  }
  const warning = row.warningCode === 'media.subtitle_codec_unsupported'
  const statusClass = warning
    ? 'border-amber-400/40 text-amber-300'
    : failed
      ? 'border-rose-400/40 bg-rose-400/5 text-rose-300'
      : row.status === 'succeeded'
        ? 'border-emerald-400/30 text-emerald-300'
        : row.active
          ? 'border-streamix-accent/40 text-streamix-accent'
          : 'border-streamix-border text-streamix-muted'
  return (
    <li
      aria-label={name}
      className="min-w-0 rounded-xl border border-streamix-border bg-streamix-background p-3"
    >
      <div className="grid min-w-0 grid-cols-[3rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
        <div
          aria-hidden="true"
          className="relative mt-1 grid h-12 w-12 place-items-center overflow-hidden rounded-lg bg-streamix-panel-soft sm:h-14 sm:w-16"
        >
          <svg
            className="size-6 text-streamix-accent/60"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="m9 5 11 7-11 7z" />
          </svg>
          {image && (
            <img
              src={image}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setBrokenImage(image)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
        </div>
        <div className="min-w-0">
          {row.seriesId ? (
            <Link
              className="line-clamp-2 break-words text-sm font-semibold hover:text-streamix-accent"
              to={'/admin/series/' + row.seriesId + '/edit'}
            >
              {name}
            </Link>
          ) : (
            <p className="line-clamp-2 break-words text-sm font-semibold">{name}</p>
          )}
          {row.filename && row.filename !== row.title && (
            <p title={row.filename} className="mt-0.5 truncate text-[11px] text-streamix-muted">
              {row.filename}
            </p>
          )}
          <p className="mt-1 break-words text-xs text-streamix-accent">
            {t(stages[row.stage] ?? 'admin.stageOther')}
            {row.trackCodec ? ' · ' + (row.trackLocale || '—') + ' · ' + row.trackCodec : ''}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span
            className={'whitespace-nowrap rounded-full border px-2 py-1 text-[10px] ' + statusClass}
          >
            {t(warning ? 'admin.processingWarning' : (statuses[row.status] ?? 'admin.statusOther'))}
          </span>
          <ProcessingTaskMenu
            row={row}
            expanded={expanded}
            onDetails={() => setExpanded((value) => !value)}
            refresh={refresh}
          />
        </div>
        <div className="col-span-3 min-w-0 sm:col-span-2 sm:col-start-2">
          <div className="flex items-center gap-2">
            <div
              role="progressbar"
              aria-label={t('admin.processingProgressLabel') + ': ' + name}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={typeof percent === 'number' ? percent : pending ? 0 : undefined}
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-streamix-panel-soft"
            >
              <div
                className={'h-full rounded-full ' + (failed ? 'bg-rose-400' : 'bg-streamix-accent')}
                style={{
                  width: typeof percent === 'number' ? percent + '%' : pending ? '0%' : '100%',
                  opacity: typeof percent === 'number' ? 1 : 0.3,
                  backgroundColor:
                    typeof percent !== 'number' && !pending ? 'transparent' : undefined,
                  backgroundImage:
                    typeof percent !== 'number' && !pending
                      ? failed
                        ? 'repeating-linear-gradient(90deg,var(--color-rose-400) 0 5px,transparent 5px 10px)'
                        : 'repeating-linear-gradient(90deg,var(--color-streamix-accent) 0 5px,transparent 5px 10px)'
                      : undefined,
                }}
              />
            </div>
            <span className="shrink-0 text-[11px] text-streamix-muted">
              {typeof percent === 'number' ? formatNumber(percent) + '%' : pending ? '0%' : '—'}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-streamix-muted">
            {t('admin.processingUpdated')}
            {': '}
            <time dateTime={row.updatedAt} title={date(row.updatedAt)}>
              {relative()}
            </time>
            {phase === 'verifying' || phase === 'publishing'
              ? ' · ' +
                t(
                  phase === 'verifying'
                    ? 'admin.processingVerifying'
                    : 'admin.processingPublishing',
                )
              : ''}
          </p>
          {signal && signal !== 'none' && (
            <p
              className={
                'mt-1 text-[11px] ' +
                (['stale', 'expired'].includes(signal) || noAdvance
                  ? 'text-amber-300'
                  : 'text-streamix-muted')
              }
            >
              {t(
                noAdvance
                  ? 'admin.processingNoAdvance'
                  : (signals[signal] ?? 'admin.processingNotReported'),
              )}
            </p>
          )}
          {!pending && typeof percent !== 'number' && (
            <span className="sr-only">{t('admin.processingUnknownProgress')}</span>
          )}
        </div>
      </div>
      {warning && (
        <p className="mt-2 text-xs text-amber-300">{t('admin.processingSubtitleUnsupported')}</p>
      )}
      {expanded && (
        <div className="mt-3 border-t border-streamix-border pt-3">
          <dl className="grid min-w-0 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
            {(
              [
                { key: 'admin.processingCreated', value: row.createdAt },
                { key: 'admin.processingUpdated', value: row.updatedAt },
                { key: 'admin.processingHeartbeat', value: row.heartbeatAt },
                { key: 'admin.processingLastAdvance', value: row.progress?.lastAdvanceAt },
              ] satisfies { key: TranslationKey; value?: string | null }[]
            ).map((entry) => (
              <div key={entry.key}>
                <dt className="text-streamix-muted">{t(entry.key)}</dt>
                <dd className="mt-0.5 break-words">{date(entry.value)}</dd>
              </div>
            ))}
          </dl>
          {row.status === 'retry' && row.availableAt && (
            <p className="mt-3 text-xs text-streamix-accent">
              {t('admin.processingNextAttempt')}
              {': '}
              {date(row.availableAt)}
            </p>
          )}
          <p className="mt-3 text-xs text-streamix-muted">
            {t('admin.processingAttempts')}
            {': '}
            {formatNumber(row.attempts)}
          </p>
          {failed && row.errorCode && (
            <p className="mt-2 break-words text-xs text-rose-300">
              {t('admin.processingFailure')}
              {': '}
              {row.errorCode}
            </p>
          )}
          {failed &&
            row.stage === 'prepare_subtitle' &&
            row.canRetry === false &&
            row.trackCodec &&
            !['subrip', 'ass', 'ssa', 'webvtt', 'mov_text', 'text'].includes(row.trackCodec) && (
              <p className="mt-2 text-xs text-amber-300">
                {t('admin.processingSubtitleUnsupported')}
              </p>
            )}
        </div>
      )}
    </li>
  )
}
