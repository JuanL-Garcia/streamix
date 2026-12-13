import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { authApi } from '../api/authApi'
import { mapAuthError } from '../api/mapAuthError'
import { ApiError } from '../../../shared/api/ApiError'
import FormField from '../../../shared/components/FormField'
import PasswordField from '../../../shared/components/PasswordField'
import Button from '../../../shared/components/Button'
import AuthIcon from '../../../shared/components/AuthIcon'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import {
  focusFirstInvalidField,
  validateRegister,
} from './authFormValidation'
import type { AuthFieldErrors } from './authFormValidation'


export default function RegisterForm() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()

  const [errors, setErrors] = useState<AuthFieldErrors>({})
  const [messageKey, setMessageKey] =
    useState<TranslationKey | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const formRef = useRef<HTMLFormElement | null>(null)
  const mountedRef = useRef(false)
  const pendingRef = useRef(false)
  const controllerRef = useRef<AbortController | null>(null)
  const timeoutRef =
    useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      controllerRef.current?.abort()
      clearTimeout(timeoutRef.current)
    }
  }, [])

  useEffect(() => {
    if (
      !isSubmitting &&
      formRef.current &&
      Object.keys(errors).length > 0
    ) {
      focusFirstInvalidField(formRef.current, errors)
    }
  }, [errors, isSubmitting])

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (!mountedRef.current || pendingRef.current) return

    const form = event.currentTarget
    const nextErrors = validateRegister(form)

    setErrors(nextErrors)
    setMessageKey(null)

    if (Object.keys(nextErrors).length > 0) return

    const data = new FormData(form)

    // Capturamos el idioma elegido al enviar.
    const submittedLocale = locale

    const payload = {
      username: String(data.get('username') ?? '').trim(),
      email: String(data.get('email') ?? '').trim(),
      password: String(data.get('password') ?? ''),
      interfaceLocale: submittedLocale,
    }

    const controller = new AbortController()

    controllerRef.current = controller
    pendingRef.current = true
    setIsSubmitting(true)

    let timedOut = false

    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 20_000)

    timeoutRef.current = timeout

    const isCurrentRequest = () =>
      mountedRef.current &&
      controllerRef.current === controller

    try {
      await authApi.register(payload, {
        locale: submittedLocale,
        signal: controller.signal,
      })

      if (!isCurrentRequest()) return

      if (timedOut) {
        setMessageKey('auth.registrationUncertain')
        return
      }

      if (controller.signal.aborted) return

      // No conservamos contraseñas en la navegación.
      for (const name of ['password', 'confirmPassword']) {
        const input = form.elements.namedItem(name)

        if (input instanceof HTMLInputElement) {
          input.value = ''
        }
      }

      navigate('/verify-email/pending', {
        replace: true,
      })
    } catch (error) {
      if (!isCurrentRequest()) return

      if (timedOut) {
        setMessageKey('auth.registrationUncertain')
        return
      }

      if (controller.signal.aborted) return

      const localized = mapAuthError(error, 'register')
      if (!localized) return

      // Symfony puede haber creado la cuenta antes de fallar
      // el envío del correo o perderse la respuesta.
      if (
        error instanceof ApiError &&
        (
          error.kind === 'network' ||
          error.kind === 'response' ||
          error.status >= 500
        )
      ) {
        setMessageKey('auth.registrationUncertain')
        return
      }

      const fieldErrors: AuthFieldErrors = {}

      for (
        const field of ['username', 'email', 'password'] as const
      ) {
        const key = localized.fieldErrorKeys[field]
        if (key) fieldErrors[field] = key
      }

      setErrors(fieldErrors)

      setMessageKey(
        localized.fieldErrorKeys.interfaceLocale ??
        localized.messageKey,
      )
    } finally {
      clearTimeout(timeout)

      if (controllerRef.current === controller) {
        controllerRef.current = null
        timeoutRef.current = undefined
        pendingRef.current = false

        if (mountedRef.current) {
          setIsSubmitting(false)
        }
      }
    }
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
      onChange={() => {
        if(pendingRef.current) return
        setErrors({})
        setMessageKey(null)
      }}
      aria-busy={isSubmitting}
      className="grid min-w-0 grid-cols-1 gap-5"
    >
      <fieldset disabled={isSubmitting} className='m-0 grid min-w-0 grid-cols-1 gap-5 border-0 p-0' >
        <FormField
          id="register-username"
          name="username"
          label={t('auth.username')}
          placeholder={t('auth.username')}
          autoComplete="username"
          maxLength={100}
          error={errors.username ? t(errors.username) : undefined}
          icon={<AuthIcon name="user" />}
          hideLabel
          required
        />

        <FormField
          id="register-email"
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
        />

        <PasswordField
          id="register-password"
          name="password"
          label={t('auth.password')}
          placeholder={t('auth.password')}
          autoComplete="new-password"
          minLength={8}
          error={errors.password ? t(errors.password) : undefined}
          showLabel={t('auth.showPassword')}
          hideLabelText={t('auth.hidePassword')}
          hideLabel
          required
        />

        <PasswordField
          id="register-confirmation"
          name="confirmPassword"
          label={t('auth.confirmPassword')}
          placeholder={t('auth.confirmPassword')}
          autoComplete="new-password"
          minLength={8}
          error={errors.confirmPassword ? t(errors.confirmPassword) : undefined}
          showLabel={t('auth.showConfirmation')}
          hideLabelText={t('auth.hideConfirmation')}
          hideLabel
          required
        />

        <div>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              name="acceptTerms"
              className="mt-0.5 size-5 shrink-0 accent-streamix-primary"
              required
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={
                errors.acceptTerms ? 'register-terms-error' : undefined
              }
            />

            <span>
              {t('auth.acceptTerms')}{' '}
              <a
                className="text-streamix-accent underline"
                href="/terminos"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('auth.terms')}<span className="sr-only"> ({t('legal.newTab')})</span>
              </a>{' '}
              {t('auth.and')}{' '}
              <a
                className="text-streamix-accent underline"
                href="/privacidad"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('auth.privacy')}<span className="sr-only"> ({t('legal.newTab')})</span>
              </a>
            </span>
          </label>

          {errors.acceptTerms && (
            <p
              id="register-terms-error"
              className="mt-2 text-sm text-rose-300"
            >
              {t(errors.acceptTerms)}
            </p>
          )}
        </div>

        <p
          role="status"
          className="text-sm leading-relaxed text-streamix-muted"
        >
          {messageKey
            ? t(messageKey)
            : Object.keys(errors).length > 0
              ? t('auth.reviewFields')
              : ''
          }
        </p>

        <Button
          type="submit"
          fullWidth
          loading={isSubmitting}
          loadingLabel={t('auth.registering')}
          endIcon={<span className="text-xl">→</span>}
        >
          {t('auth.registerSubmit')}
        </Button>
      </fieldset>
    </form>
  )
}