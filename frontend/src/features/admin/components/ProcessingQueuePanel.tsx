/** Presenta el estado de la cola y las acciones disponibles para cada trabajo multimedia. */
import Button from '../../../shared/components/Button'
import { useI18n } from '../../../i18n/useI18n'
import type { useProcessingQueue } from '../hooks/useProcessingQueue'
import type { ProcessingFilter } from '../api/processingApi'
import type { TranslationKey } from '../../../i18n/resources'
import ProcessingTaskCard from './ProcessingTaskCard'
const filters: { value: ProcessingFilter; label: TranslationKey }[] = [
  { value: 'all', label: 'admin.processingFilterAll' },
  { value: 'running', label: 'admin.processingRunningCount' },
  { value: 'pending', label: 'admin.processingPendingCount' },
  { value: 'completed', label: 'admin.processingCompletedCount' },
  { value: 'analyzed', label: 'admin.processingAnalyzedCount' },
  { value: 'failed', label: 'admin.processingFailedCount' },
]
export default function ProcessingQueuePanel({
  queue,
}: {
  queue: ReturnType<typeof useProcessingQueue>
}) {
  const { t, formatNumber } = useI18n()
  const { data, summary, current, page, setPage, filter, setFilter, refresh } = queue
  return (
    <div className="mt-5 min-w-0 space-y-4" aria-busy={!current}>
      <p className="text-xs text-streamix-muted">{t('admin.processingRefreshHelp')}</p>
      <div
        role="group"
        aria-label={t('admin.processingFilterLabel')}
        className="flex flex-wrap gap-2"
      >
        {filters.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
            className={
              'inline-flex min-h-9 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-streamix-accent ' +
              (filter === item.value
                ? 'border-streamix-accent bg-streamix-primary/15 text-streamix-accent'
                : 'border-streamix-border text-streamix-muted hover:text-streamix-text')
            }
          >
            {t(item.label)}
            <span className="rounded bg-streamix-panel-soft px-1.5 py-0.5 font-semibold">
              {summary
                ? formatNumber(item.value === 'all' ? summary.total : summary.byStatus[item.value])
                : '—'}
            </span>
          </button>
        ))}
      </div>
      {!current && <p role="status">{t('admin.processingLoading')}</p>}
      {current?.error && (
        <div role="alert" className="space-y-2 text-sm">
          <p>{t('admin.processingLoadFailed')}</p>
          <Button size="sm" variant="secondary" onClick={refresh}>
            {t('admin.retry')}
          </Button>
        </div>
      )}
      {data && (
        <>
          {data.data.length === 0 ? (
            <p className="rounded-xl border border-dashed border-streamix-border p-6 text-center text-sm">
              {t(filter === 'all' ? 'admin.processingEmpty' : 'admin.processingFilterEmpty')}
            </p>
          ) : (
            <ul className="space-y-2.5">
              {data.data.map((row) => (
                <ProcessingTaskCard
                  key={row.id}
                  row={row}
                  now={data.serverTime}
                  refresh={refresh}
                />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-streamix-border pt-3 text-xs">
            <span>
              {t('admin.processingTotal').replace('{count}', formatNumber(data.pagination.total))}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                {t('admin.previousPage')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= data.pagination.pages}
                onClick={() => setPage((value) => value + 1)}
              >
                {t('admin.nextPage')}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
