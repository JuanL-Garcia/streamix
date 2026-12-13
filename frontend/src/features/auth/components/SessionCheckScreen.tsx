/** Presenta el estado de comprobación de sesión para evitar mostrar contenido privado antes de validarla. */
import AuthLayout from '../../../shared/layouts/AuthLayout'
import Button from '../../../shared/components/Button'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../hooks/useAuth'

export default function SessionCheckScreen() {
  const { t } = useI18n()
  const { state, retrySession } = useAuth()

  return (
    <AuthLayout tagline={t('common.tagline')} titleId="session-check-title">
      <div className="mb-5">
        <LanguageSelector />
      </div>

      <h1 id="session-check-title" className="mb-4 text-center text-2xl font-bold">
        {t('auth.checkingSession')}
      </h1>

      <p role="status" className="text-center text-sm leading-relaxed text-streamix-muted">
        {t(state.errorKey ?? 'auth.checkingSession')}
      </p>

      {state.errorKey && (
        <Button fullWidth className="mt-6" onClick={() => void retrySession()}>
          {t('auth.retrySession')}
        </Button>
      )}
    </AuthLayout>
  )
}
