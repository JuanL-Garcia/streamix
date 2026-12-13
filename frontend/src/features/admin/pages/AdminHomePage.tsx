/** Reúne las estadísticas y los procesos multimedia de la pantalla administrativa inicial. */
import ProcessingSummary from '../components/ProcessingSummary'
import { useProcessingQueue } from '../hooks/useProcessingQueue'
import ProcessingQueuePanel from '../components/ProcessingQueuePanel'
import AgeDistribution from '../components/AgeDistribution'
import { useDashboardStats } from '../hooks/useDashboardStats'
import { useId } from 'react'
import type { ReactNode } from 'react'
import type { TranslationKey } from '../../../i18n/resources'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../../auth/hooks/useAuth'
import AdminLayout from '../layouts/AdminLayout'
import Button from '../../../shared/components/Button'
import type { DashboardStats } from '../api/dashboardApi'

function DashboardPanel({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 rounded-2xl border border-streamix-border bg-streamix-panel p-5 sm:p-6"
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      {description && <p className="mt-1 text-sm text-streamix-muted">{description}</p>}
      {children}
    </section>
  )
}

const metrics = [
  { label: 'admin.totalUsers', field: 'users' },
  { label: 'admin.totalTitles', field: 'titles' },
  { label: 'admin.totalSeasons', field: 'seasons' },
  { label: 'admin.totalVideos', field: 'videos' },
] satisfies { label: TranslationKey; field: keyof DashboardStats['totals'] }[]

export default function AdminHomePage() {
  const { t, formatNumber } = useI18n()
  const { state, persistenceAvailable } = useAuth()
  const { data, loading, error, refresh } = useDashboardStats()
  const queue = useProcessingQueue()
  if (state.status !== 'authenticated') return null

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{t('admin.welcome')}</h1>
            <p className="mt-2 text-streamix-muted">{t('admin.description')}</p>
          </div>
          <Button size="sm" variant="secondary" disabled={loading} onClick={refresh}>
            {t('admin.refreshDashboard')}
          </Button>
        </div>
        {!persistenceAvailable && (
          <p
            role="status"
            className="rounded-xl border border-streamix-border bg-streamix-panel p-4 text-sm text-streamix-muted"
          >
            {t('auth.memorySession')}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-400/40 p-4 text-sm text-rose-300"
          >
            {t('admin.statsLoadFailed')}
          </p>
        )}
        <div aria-busy={loading} className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <section
              key={metric.label}
              className="min-w-0 rounded-2xl border border-streamix-border bg-streamix-panel p-5"
            >
              <h2 className="text-sm font-medium text-streamix-muted">{t(metric.label)}</h2>
              <p className="mt-4 break-words text-4xl font-bold text-streamix-accent">
                {data ? (
                  formatNumber(data.totals[metric.field])
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">
                      {t(loading ? 'admin.statsLoading' : 'admin.statsUnavailable')}
                    </span>
                  </>
                )}
              </p>
              <p className="mt-3 text-xs text-streamix-muted">
                {t(metric.field === 'videos' ? 'admin.videosDescription' : 'admin.statsScope')}
              </p>
            </section>
          ))}
        </div>
        <div className="grid min-w-0 items-stretch gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <DashboardPanel
            title={t('admin.processing')}
            description={t('admin.processingDescription')}
          >
            <ProcessingQueuePanel queue={queue} />
          </DashboardPanel>
          <div className="min-w-0 space-y-6">
            <DashboardPanel
              title={t('admin.distribution')}
              description={t('admin.distributionDescription')}
            >
              <AgeDistribution data={data} loading={loading} />
            </DashboardPanel>
            <ProcessingSummary summary={queue.summary} error={queue.current?.error} />
          </div>
        </div>
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          {(['admin.mostViewed', 'admin.recentActivity'] as const).map((key) => (
            <DashboardPanel key={key} title={t(key)}>
              <p className="mt-6 inline-flex rounded-full border border-streamix-border bg-streamix-panel-soft px-4 py-2 text-sm text-streamix-muted">
                {t('common.comingSoon')}
              </p>
            </DashboardPanel>
          ))}
        </div>
      </div>
    </AdminLayout>
  )
}
