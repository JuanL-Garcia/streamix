import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import AuthLayout from '../../../shared/layouts/AuthLayout'
import Button from '../../../shared/components/Button'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import { ApiError } from '../../../shared/api/ApiError'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import { authApi } from '../api/authApi'
import { useAuth } from '../hooks/useAuth'

export default function UnverifiedAccountPage() {
  const { locale, t } = useI18n()
  const { pendingVerification, clearPendingVerification } = useAuth()
  const [isSending, setIsSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [messageKey, setMessageKey] = useState<TranslationKey | null>(null)
  const [retryAt, setRetryAt] = useState(0)
  const [now, setNow] = useState(Date.now)
  const controllerRef = useRef<AbortController | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (!pendingVerification) return
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [pendingVerification])

  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
      controllerRef.current = null
      clearTimeout(timeoutRef.current)
    }
  }, [pendingVerification])

  const contextAvailable = pendingVerification !== null && pendingVerification.expiresAt > now
  const isRateLimited = retryAt > now

  async function handleResend() {
    if (!pendingVerification || pendingVerification.expiresAt <= Date.now() ||
      controllerRef.current || retryAt > Date.now() || sent) return

    const controller = new AbortController()
    controllerRef.current = controller
    setIsSending(true)
    setMessageKey(null)
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 15_000)
    timeoutRef.current = timeout
    const isCurrentRequest = () => controllerRef.current === controller

    try {
      await authApi.resendVerification(pendingVerification.contextToken, {
        locale, signal: controller.signal,
      })
      if (!isCurrentRequest()) return
      if (timedOut) {
        setMessageKey('auth.resendUncertain')
        return
      }
      if (controller.signal.aborted) return
      setSent(true)
      setMessageKey('auth.resendRequested')
    } catch (error) {
      if (!isCurrentRequest()) return
      if (timedOut) {
        setMessageKey('auth.resendUncertain')
        return
      }
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.kind === 'http' && error.status === 410) {
        clearPendingVerification()
        return
      }
      if (error instanceof ApiError && error.kind === 'http' && error.status === 429) {
        const retryAfter = error.retryAfterSeconds
        const seconds = typeof retryAfter === 'number' && Number.isFinite(retryAfter)
          ? Math.max(1, retryAfter) : 60
        // The context expires after ten minutes even if Retry-After is longer.
        setRetryAt(Math.min(pendingVerification.expiresAt, Date.now() + seconds * 1000))
        setMessageKey('auth.resendRateLimited')
        return
      }
      setMessageKey('auth.resendUncertain')
    } finally {
      clearTimeout(timeout)
      if (isCurrentRequest()) {
        controllerRef.current = null
        timeoutRef.current = undefined
        setIsSending(false)
      }
    }
  }

  return (
    <AuthLayout tagline={t('common.tagline')} titleId="unverified-title">
      <div className="mb-5"><LanguageSelector /></div>
      <h1 id="unverified-title" className="mb-4 text-center text-3xl font-bold">
        {t(contextAvailable ? 'auth.unverifiedTitle' : 'auth.verificationContextExpiredTitle')}
      </h1>
      {contextAvailable && pendingVerification ? (
        <>
          <p className="mb-6 text-center text-streamix-muted">{t('auth.unverifiedDescription')}</p>
          <dl className="mb-6 space-y-3 rounded-xl border border-streamix-border p-4">
            <div>
              <dt className="text-sm text-streamix-muted">{t('auth.username')}</dt>
              <dd className="break-words">{pendingVerification.username}</dd>
            </div>
            <div>
              <dt className="text-sm text-streamix-muted">{t('auth.email')}</dt>
              <dd className="break-all">{pendingVerification.maskedEmail}</dd>
            </div>
          </dl>
          {!sent && (
            <>
              <p className="mb-5 text-center text-streamix-muted">{t('auth.resendConfirmation')}</p>
              <Button fullWidth loading={isSending} loadingLabel={t('auth.resendingVerification')}
                disabled={isRateLimited} onClick={() => void handleResend()}>
                {t('auth.resendVerification')}
              </Button>
            </>
          )}
          <p role="status" className="mt-4 text-center text-sm text-streamix-muted">
            {isRateLimited ? t('auth.resendRateLimited') : messageKey ? t(messageKey) : ''}
          </p>
        </>
      ) : (
        <p className="text-center text-streamix-muted">{t('auth.verificationContextExpiredDescription')}</p>
      )}
      <Link to="/login" replace onClick={clearPendingVerification} className="text-button mt-6 block text-center">
        {t('common.backToLogin')}
      </Link>
    </AuthLayout>
  )
}
