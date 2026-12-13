/** Agrupa las opciones de cuenta, idioma y cierre de sesión del área administrativa. */
import { Link } from 'react-router'
import { useRef } from 'react'
import Button from '../../../shared/components/Button'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../../auth/hooks/useAuth'

export default function AdminAccountMenu() {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const { locale, t } = useI18n()

  const {
    state,
    isLoggingOut,
    isSavingInterfaceLocale,
    interfaceLocaleErrorKey,
    saveInterfaceLocale,
  } = useAuth()

  if (state.status !== 'authenticated') return null

  const roleKey = state.user.roles.includes('ROLE_SUPER_USER')
    ? 'admin.superUser'
    : state.user.roles.includes('ROLE_ADMIN')
      ? 'admin.administrator'
      : 'admin.account'

  return (
    <details
      ref={detailsRef}
      className="relative min-w-0"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return

        const details = detailsRef.current

        if (details?.open) {
          details.open = false
          details.querySelector('summary')?.focus()
          event.stopPropagation()
        }
      }}
      onBlur={(event) => {
        const next = event.relatedTarget

        if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
          event.currentTarget.open = false
        }
      }}
    >
      <summary
        className="flex min-h-11 max-w-full cursor-pointer list-none
                    items-center gap-3 rounded-xl border border-streamix-border
                    bg-streamix-panel px-3 py-2
                    focus-visible:outline-2 focus-visible:outline-offset-2
                    focus-visible:outline-streamix-accent"
      >
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full
                        bg-streamix-primary/20 font-semibold text-streamix-accent"
        >
          {state.user.email.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 text-start">
          <span className="block text-sm font-semibold">{t('admin.account')}</span>
          {roleKey !== 'admin.account' && (
            <span className="block text-xs text-streamix-muted">{t(roleKey)}</span>
          )}
        </span>
        <span aria-hidden="true" className="text-streamix-muted">
          ▾
        </span>
      </summary>
      <div
        className="absolute end-0 top-full z-30 mt-3 w-64
                max-w-[calc(100vw-2rem)] rounded-2xl
                border border-streamix-border bg-streamix-panel p-4
                shadow-[0_12px_30px_rgba(0,0,0,0.35)]"
      >
        <p className="mb-4 break-all text-sm text-streamix-muted">{state.user.email}</p>
        <Link
          to="/account"
          onClick={() => {
            if (detailsRef.current) detailsRef.current.open = false
          }}
          className="mb-4 block w-full rounded-lg border border-streamix-border px-3 py-2 text-start text-sm hover:border-streamix-accent"
        >
          {t('account.title')}
        </Link>

        <Link
          to="/release-notes"
          onClick={() => {
            if (detailsRef.current) detailsRef.current.open = false
          }}
          className="mb-4 block w-full rounded-lg border border-streamix-border px-3 py-2 text-start text-sm hover:border-streamix-accent"
        >
          {t('common.releaseNotes')}
        </Link>

        {state.user.roles.some((role) => role === 'ROLE_ADMIN' || role === 'ROLE_SUPER_USER') && (
          <>
            <LanguageSelector
              disabled={isSavingInterfaceLocale || isLoggingOut}
              onLocaleChange={(selected) => {
                void saveInterfaceLocale(selected)
              }}
            />

            <p role="status" className="mt-3 text-sm leading-relaxed text-streamix-muted">
              {isSavingInterfaceLocale
                ? t('auth.savingInterfaceLocale')
                : interfaceLocaleErrorKey
                  ? t(interfaceLocaleErrorKey)
                  : ''}
            </p>
            {interfaceLocaleErrorKey && !isSavingInterfaceLocale && (
              <Button
                variant="secondary"
                fullWidth
                disabled={isLoggingOut}
                onClick={() => void saveInterfaceLocale(locale)}
              >
                {t('auth.retryInterfaceLocale')}
              </Button>
            )}
          </>
        )}
      </div>
    </details>
  )
}
