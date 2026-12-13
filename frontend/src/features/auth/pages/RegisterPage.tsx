/** Presenta el registro y conserva el idioma elegido durante el flujo de creación de cuenta. */
import AuthLayout from '../../../shared/layouts/AuthLayout'
import RegisterForm from '../components/RegisterForm'
import { Link } from 'react-router'
import { useI18n } from '../../../i18n/useI18n'
import LanguageSelector from '../../../shared/components/LanguageSelector'

export default function RegisterPage() {
  const { t } = useI18n()

  return (
    <AuthLayout tagline={t('common.tagline')} titleId="register-title">
      <div className="mb-5">
        <LanguageSelector />
      </div>
      <header className="mb-8 text-center">
        <h1 id="register-title" className="mb-2 text-3xl font-bold text-streamix-text">
          {t('auth.registerTitle')}
        </h1>

        <p className="text-sm leading-relaxed text-streamix-muted">
          {t('auth.registerDescription')}
        </p>
      </header>

      <RegisterForm />

      <p className="mt-7 text-center text-sm text-streamix-muted">
        {t('auth.hasAccount')}{' '}
        <Link to="/login" className="text-button">
          {t('common.signIn')}
        </Link>
      </p>
    </AuthLayout>
  )
}
