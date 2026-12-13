/** Resume el avance de preparación y los estados devueltos por la cola. */
import { useI18n } from '../../../i18n/useI18n'
import type { ProcessingSummary as Summary } from '../api/processingApi'
export default function ProcessingSummary({
  summary,
  error,
}: {
  summary?: Summary
  error?: boolean
}) {
  const { t, formatNumber } = useI18n()
  const total = summary?.preparation.total ?? 0
  const completed = summary?.preparation.completed ?? 0
  const percent = total ? Math.floor((completed / total) * 100) : 0
  return (
    <section
      aria-label={t('admin.processingSummaryTitle')}
      className="rounded-2xl border border-streamix-border bg-streamix-panel p-5 sm:p-6"
    >
      <h2 className="text-lg font-semibold">{t('admin.processingSummaryTitle')}</h2>
      <p className="mt-1 text-xs leading-relaxed text-streamix-muted">
        {t('admin.processingSummaryScope')}
      </p>
      {!summary ? (
        <p className="mt-5 text-sm text-streamix-muted">
          {t('admin.processingSummaryUnavailable')}
        </p>
      ) : (
        <>
          {error && (
            <p className="mt-3 text-xs text-amber-300">{t('admin.processingLoadFailed')}</p>
          )}
          <div className="my-5 flex flex-wrap items-center justify-center gap-5">
            <div className="relative size-36 shrink-0">
              <svg
                viewBox="0 0 120 120"
                role="img"
                aria-label={t('admin.processingCompletedOf')
                  .replace('{done}', formatNumber(completed))
                  .replace('{total}', formatNumber(total))}
              >
                <circle
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  className="text-streamix-panel-soft"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  strokeLinecap="round"
                  pathLength="100"
                  strokeDasharray={percent + ' 100'}
                  transform="rotate(-90 60 60)"
                  className="text-streamix-accent"
                />
              </svg>
              <span
                aria-hidden="true"
                className="absolute inset-0 grid place-items-center text-3xl font-bold"
              >
                {total ? formatNumber(percent) + '%' : '—'}
              </span>
            </div>
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                {t('admin.processingCompletedOf')
                  .replace('{done}', formatNumber(completed))
                  .replace('{total}', formatNumber(total))}
              </p>
              <p className="text-xs text-streamix-muted">{t('admin.processingPreparation')}</p>
              {!total && (
                <p className="max-w-60 text-xs text-streamix-muted">
                  {t('admin.processingNoTasks')}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['video', 'audio', 'subtitle'] as const).map((type) => (
              <div
                key={type}
                className="min-w-0 rounded-xl border border-streamix-border p-2 text-center"
              >
                <p className="break-words text-xs text-streamix-muted">
                  {t(
                    type === 'video'
                      ? 'admin.processingVideoType'
                      : type === 'audio'
                        ? 'admin.processingAudioType'
                        : 'admin.processingSubtitleType',
                  )}
                </p>
                <p className="mt-1 text-xl font-semibold text-streamix-accent">
                  {formatNumber(summary.byType[type])}
                </p>
              </div>
            ))}
          </div>
          <h3 className="mb-2 mt-5 text-sm font-semibold">
            {t('admin.processingAllTasks')} · {formatNumber(summary.total)}
          </h3>
          <dl className="space-y-2 text-sm">
            {(['pending', 'running', 'completed', 'analyzed', 'failed'] as const).map((status) => (
              <div key={status} className="flex justify-between gap-2">
                <dt className="text-streamix-muted">
                  {t(
                    status === 'pending'
                      ? 'admin.processingPendingCount'
                      : status === 'running'
                        ? 'admin.processingRunningCount'
                        : status === 'completed'
                          ? 'admin.processingCompletedCount'
                          : status === 'analyzed'
                            ? 'admin.processingAnalyzedCount'
                            : 'admin.processingFailedCount',
                  )}
                </dt>
                <dd
                  className={
                    status === 'failed' && summary.byStatus.failed
                      ? 'font-semibold text-rose-300'
                      : 'font-semibold'
                  }
                >
                  {formatNumber(summary.byStatus[status])}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 border-t border-streamix-border pt-3 text-xs text-streamix-muted">
            {t('admin.processingAuxiliary')}: {formatNumber(summary.byType.other)}
          </p>
        </>
      )}
    </section>
  )
}
