/** Valida credenciales, controla el envío y presenta los errores del inicio de sesión. */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import type { FormEvent } from 'react'
import FormField from '../../../shared/components/FormField'
import PasswordField from '../../../shared/components/PasswordField'
import Button from '../../../shared/components/Button'
import AuthIcon from '../../../shared/components/AuthIcon'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import { focusFirstInvalidField, validateLogin } from './authFormValidation'
import type { AuthFieldErrors } from './authFormValidation'
import { useAuth } from '../hooks/useAuth'
import { mapAuthError } from '../api/mapAuthError'

export default function LoginForm() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [errors, setErrors] = useState<AuthFieldErrors>({})
  const [messageKey, setMessageKey] = useState<TranslationKey | null>(null)

  const {
    state,
    pendingVerification,
    login,
    retrySession,
    isLoggingIn,
    isLoggingOut,
    persistenceAvailable,
  } = useAuth()

  useEffect(() => {
    if (pendingVerification) navigate('/verify-email/unverified', { replace: true })
  }, [pendingVerification, navigate])

  const isUnavailable = isLoggingIn || isLoggingOut || state.status !== 'anonymous'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (isUnavailable) return

    const form = event.currentTarget
    const nextErrors = validateLogin(form)

    setErrors(nextErrors)
    setMessageKey(null)

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalidField(form, nextErrors)
      return
    }

    const data = new FormData(form)

    const payload = {
      email: String(data.get('email') ?? ''),
      password: String(data.get('password') ?? ''),
    }

    try {
      await login(payload)
    } catch (error) {
      const localized = mapAuthError(error, 'login')

      if (localized) {
        setMessageKey(localized.messageKey)
      }
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      onChange={() => {
        setErrors({})
        setMessageKey(null)
      }}
      className="grid min-w-0 grid-cols-1 gap-5"
    >
      <FormField
        id="login-email"
        name="email"
        type="email"
        label={t('auth.email')}
        placeholder={t('auth.email')}
        autoComplete="email"
        maxLength={180}
        error={errors.email ? t(errors.email) : undefined}
        icon={<AuthIcon name="mail" />}
        hideLabel
        required
        disabled={isUnavailable}
      />

      <PasswordField
        id="login-password"
        name="password"
        label={t('auth.password')}
        placeholder={t('auth.password')}
        autoComplete="current-password"
        error={errors.password ? t(errors.password) : undefined}
        showLabel={t('auth.showPassword')}
        hideLabelText={t('auth.hidePassword')}
        hideLabel
        required
        disabled={isUnavailable}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
        <button
          type="button"
          className="text-button"
          onClick={() => setMessageKey('auth.recoveryUnavailable')}
        >
          {t('auth.forgotPassword')}
        </button>
      </div>

      <p role="status" className="text-sm leading-relaxed text-streamix-muted">
        {Object.keys(errors).length > 0
          ? t('auth.reviewFields')
          : messageKey
            ? t(messageKey)
            : state.errorKey
              ? t(state.errorKey)
              : state.status === 'authenticated'
                ? t('auth.loginSuccess')
                : state.status === 'checking'
                  ? t('auth.checkingSession')
                  : ''}
      </p>
      {state.status === 'checking' && state.errorKey && (
        <Button
          variant="secondary"
          fullWidth
          onClick={() => void retrySession()}
          disabled={isLoggingIn}
        >
          {t('auth.retrySession')}
        </Button>
      )}

      {state.status === 'authenticated' && !persistenceAvailable && (
        <p className="text-sm leading-relaxed text-streamix-muted">{t('auth.memorySession')}</p>
      )}

      <Button
        type="submit"
        fullWidth
        loading={isLoggingIn}
        loadingLabel={t('auth.loggingIn')}
        disabled={isLoggingOut || state.status !== 'anonymous'}
        endIcon={<span className="text-xl">→</span>}
      >
        {t('auth.loginSubmit')}
      </Button>
    </form>
  )
}
