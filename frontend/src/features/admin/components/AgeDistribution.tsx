/** Representa la distribución del catálogo por clasificación de edad usando los datos del dashboard. */
import { useI18n } from '../../../i18n/useI18n'
import type { DashboardStats } from '../api/dashboardApi'

const labels: Record<number, string> = { 0: 'G', 7: 'PG', 13: 'PG-13', 17: 'R', 18: 'NC-17' }
const colors = ['#00bfff', '#137dff', '#6d5cff', '#ab6dff', '#ed82e2', '#94a3b8']

export default function AgeDistribution({
  data,
  loading,
}: {
  data: DashboardStats | null
  loading: boolean
}) {
  const { t, formatNumber } = useI18n()
  if (!data)
    return (
      <p className="py-16 text-center text-sm text-streamix-muted">
        {t(loading ? 'admin.statsLoading' : 'admin.statsUnavailable')}
      </p>
    )
  const total = data.totals.titles
  const groups = data.distribution.map((group, index) => {
    const percent = total ? (group.count / total) * 100 : 0
    const entry = {
      ...group,
      percent,
      offset: total
        ? (data.distribution.slice(0, index).reduce((sum, item) => sum + item.count, 0) / total) *
          100
        : 0,
      color: colors[index % colors.length],
      label: group.ageRating === null ? t('admin.unrated') : labels[group.ageRating],
    }
    return entry
  })
  return (
    <div className="mt-6 space-y-5">
      {total === 0 ? (
        <p className="py-12 text-center text-sm text-streamix-muted">
          {t('admin.distributionEmpty')}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-6">
          <svg
            viewBox="0 0 160 160"
            role="img"
            aria-label={t('admin.ageDistributionChart')}
            className="size-44 shrink-0"
          >
            <circle cx="80" cy="80" r="60" fill="none" stroke="#203d61" strokeWidth="18" />
            {groups
              .filter((group) => group.count > 0)
              .map((group) => (
                <circle
                  key={group.label}
                  cx="80"
                  cy="80"
                  r="60"
                  fill="none"
                  stroke={group.color}
                  strokeWidth="18"
                  pathLength="100"
                  strokeDasharray={group.percent + ' ' + (100 - group.percent)}
                  strokeDashoffset={-group.offset}
                  transform="rotate(-90 80 80)"
                />
              ))}
            <text
              x="80"
              y="78"
              textAnchor="middle"
              fill="currentColor"
              fontSize="25"
              fontWeight="700"
            >
              {formatNumber(total)}
            </text>
            <text x="80" y="99" textAnchor="middle" fill="currentColor" fontSize="11">
              {t('admin.titlesUnit')}
            </text>
          </svg>
          <ul className="min-w-0 flex-1 space-y-3 text-sm">
            {groups.map((group) => (
              <li key={group.label} className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-full"
                    style={{ backgroundColor: group.color }}
                  />
                  {group.label}
                </span>
                <span className="text-streamix-muted">
                  {formatNumber(group.count)}
                  {' · '}
                  {formatNumber(group.percent / 100, {
                    style: 'percent',
                    maximumFractionDigits: 1,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-streamix-muted">{t('admin.distributionScope')}</p>
    </div>
  )
}
