/** Comparte los enlaces administrativos y señala la pantalla activa en la navegación. */
import { NavLink } from 'react-router'
import StreamixMark from '../../../shared/components/StreamixMark'
import Button from '../../../shared/components/Button'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../../auth/hooks/useAuth'

type AdminNavigationProps = {
  onNavigate?: () => void
}

export default function AdminNavigation({ onNavigate }: AdminNavigationProps) {
  const { t } = useI18n()
  const { logout, isLoggingOut } = useAuth()

  const pendingItems = ['admin.users', 'admin.settings'] as const

  return (
    <div className="flex min-h-full flex-col gap-8 p-5">
      <div className="flex items-center gap-3">
        <StreamixMark className="h-12 w-11 shrink-0" />

        <div className="min-w-0">
          <p className="text-xl font-extrabold tracking-wide">
            STREAM<span className="text-streamix-accent">IX</span>
          </p>

          <p className="mt-1 text-xs text-streamix-muted">{t('admin.panel')}</p>
        </div>
      </div>

      <nav aria-label={t('admin.navigation')}>
        <ul className="space-y-2">
          <li>
            <NavLink
              to="/admin"
              end
              onClick={onNavigate}
              className={({ isActive }) =>
                [
                  'ui-interactive flex min-h-12 items-center',
                  'rounded-xl border px-4 py-3 text-sm font-semibold',
                  'focus-visible:outline-2 focus-visible:outline-offset-2',
                  'focus-visible:outline-streamix-accent',
                  isActive
                    ? 'border-streamix-accent bg-streamix-primary/20 text-streamix-accent'
                    : 'border-transparent text-streamix-muted hover:bg-streamix-panel-soft',
                ].join(' ')
              }
            >
              {t('admin.dashboard')}
            </NavLink>
          </li>
          <li>
            <p className="px-4 pb-2 pt-4 text-xs text-streamix-muted">{t('admin.content')}</p>

            <NavLink
              to="/admin/series"
              onClick={onNavigate}
              className={({ isActive }) =>
                [
                  'ui-interactive flex min-h-12 items-center rounded-xl',
                  'border px-4 py-3 text-sm font-semibold',
                  'focus-visible:outline-2 focus-visible:outline-offset-2',
                  'focus-visible:outline-streamix-accent',
                  isActive
                    ? 'border-streamix-accent bg-streamix-primary/20 text-streamix-accent'
                    : 'border-transparent text-streamix-muted hover:bg-streamix-panel-soft',
                ].join(' ')
              }
            >
              {t('admin.series')}
            </NavLink>
            <NavLink
              to="/admin/tags"
              onClick={onNavigate}
              className={({ isActive }) =>
                [
                  'ui-interactive mt-2 flex min-h-12 items-center rounded-xl border px-4 py-3 text-sm font-semibold',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-streamix-accent',
                  isActive
                    ? 'border-streamix-accent bg-streamix-primary/20 text-streamix-accent'
                    : 'border-transparent text-streamix-muted hover:bg-streamix-panel-soft',
                ].join(' ')
              }
            >
              {t('admin.tagsTitle')}
            </NavLink>
          </li>
          {pendingItems.map((key) => (
            <li key={key}>
              <button
                type="button"
                disabled
                className="flex min-h-12 w-full flex-wrap items-center
                                    justify-between gap-2 rounded-xl border border-transparent
                                    px-4 py-3 text-start text-sm text-streamix-muted
                                    disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{t(key)}</span>
                <span className="text-[10px]">{t('common.comingSoon')}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-auto border-t border-streamix-border pt-5">
        <Button variant="secondary" fullWidth loading={isLoggingOut} onClick={() => void logout()}>
          {t('common.signOut')}
        </Button>
      </div>
    </div>
  )
}
