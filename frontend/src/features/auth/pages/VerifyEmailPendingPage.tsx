/** Explica la verificación pendiente y maneja el reenvío según el contexto disponible. */
import { Link, useLocation } from 'react-router'
import AuthLayout from '../../../shared/layouts/AuthLayout'
import { useI18n } from '../../../i18n/useI18n'
import LanguageSelector from '../../../shared/components/LanguageSelector'

export default function VerifyEmailPendingPage() {
  const { t } = useI18n()
  const location = useLocation()

  return (
    <AuthLayout tagline={t('common.tagline')} titleId="verification-pending-title">
      <div className="mb-5">
        <LanguageSelector />
      </div>

      <div className="text-center">
        <svg
          className="mx-auto mb-6 size-14 text-streamix-accent"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 6 9 7 9-7" />
        </svg>

        <h1 id="verification-pending-title" className="mb-4 text-3xl font-bold text-streamix-text">
          {t('auth.pendingTitle')}
        </h1>

        <p className="mb-4 leading-relaxed text-streamix-muted">
          {t(
            location.state?.emailChanged === true
              ? 'account.emailChanged'
              : 'auth.pendingDescription',
          )}
        </p>

        <p className="mb-8 text-sm leading-relaxed text-streamix-muted">{t('auth.pendingHelp')}</p>

        <Link
          to="/login"
          className="ui-interactive inline-flex min-h-14 w-full items-center justify-center rounded-xl border border-streamix-accent bg-streamix-primary px-5 py-3 font-semibold text-white hover:bg-blue-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-streamix-accent"
        >
          {t('common.backToLogin')}
        </Link>
      </div>
    </AuthLayout>
  )
}
