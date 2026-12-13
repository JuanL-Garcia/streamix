/** Coordina el acceso y la navegación posterior, incluidos los casos de correo pendiente. */
import AuthLayout from '../../../shared/layouts/AuthLayout'
import LoginForm from '../components/LoginForm'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import { useI18n } from '../../../i18n/useI18n'
import { Link } from 'react-router'

export default function LoginPage() {
  const { t } = useI18n()
  return (
    <AuthLayout tagline={t('common.tagline')} titleId="login-title">
      <div className="mb-5">
        <LanguageSelector />
      </div>

      <header className="mb-8 text-center">
        <h1 id="login-title" className="mb-2 text-3xl font-bold text-streamix-text">
          {t('auth.loginTitle')}
        </h1>

        <p className="text-sm leading-relaxed text-streamix-muted">{t('auth.loginDescription')}</p>
      </header>

      <LoginForm />

      <div className="divider">
        <span>{t('common.continueWith')}</span>
      </div>

      <div className="social-buttons">
        <button type="button" disabled aria-label={`Google, ${t('common.comingSoon')}`}>
          <span className="google-mark" aria-hidden="true">
            G
          </span>
        </button>

        <button type="button" disabled aria-label={`Apple, ${t('common.comingSoon')}`}>
          <span aria-hidden="true">Apple</span>
        </button>

        <button type="button" disabled aria-label={`Facebook, ${t('common.comingSoon')}`}>
          <span className="facebook-mark" aria-hidden="true">
            f
          </span>
        </button>
      </div>

      <p className="mt-7 text-center text-sm text-streamix-muted">
        {t('auth.noAccount')}{' '}
        <Link to="/register" className="text-button">
          {t('common.signUp')}
        </Link>
      </p>
    </AuthLayout>
  )
}
