import { useEffect, useRef } from 'react'
import type { InterfaceLocale } from '../../../i18n/locales'
import { ApiError } from '../../../shared/api/ApiError'
import { authApi } from '../api/authApi'
import { createStoredSession } from '../session/sessionStorage'
import type { StoredSession } from '../types/session.types'

const RENEW_BEFORE_MS = 60_000
const RETRY_AFTER_MS = 15_000
const REQUEST_TIMEOUT_MS = 10_000
const MAX_TIMER_MS = 2_147_483_647

type Options = {
  session: StoredSession | null
  locale: InterfaceLocale
  onRenewed: (
    previous: StoredSession,
    renewed: StoredSession,
  ) => void
  onExpired: (session: StoredSession) => void
}

export function useSessionRenewal({
  session,
  locale,
  onRenewed,
  onExpired,
}: Options) {
  const localeRef = useRef(locale)
  useEffect(() => { localeRef.current = locale }, [locale])

  useEffect(() => {
    if (!session) return

    let disposed = false
    let running = false
    let nextAttemptAt = Math.max(
      Date.now(),
      session.expiresAt - RENEW_BEFORE_MS,
    )

    let renewalTimer: ReturnType<typeof setTimeout> | undefined
    let expirationTimer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | null = null
    let requestTimeout: ReturnType<typeof setTimeout> | undefined

    function expire() {
      if (disposed) return

      disposed = true
      clearTimeout(renewalTimer)
      clearTimeout(expirationTimer)
      controller?.abort()
      clearTimeout(requestTimeout)

      onExpired(session!)
    }

    function checkExpiration() {
      if (disposed) return

      const remaining = session!.expiresAt - Date.now()

      if (remaining <= 0) {
        expire()
        return
      }

      expirationTimer = setTimeout(
        checkExpiration,
        Math.min(remaining, MAX_TIMER_MS),
      )
    }

    function scheduleRenewal() {
      if (disposed || running) return

      clearTimeout(renewalTimer)

      renewalTimer = setTimeout(
        () => void renew(),
        Math.min(
          Math.max(0, nextAttemptAt - Date.now()),
          MAX_TIMER_MS,
        ),
      )
    }

    async function renew() {
      if (disposed || running) return

      if (Date.now() >= session!.expiresAt) {
        expire()
        return
      }

      // Evita adelantar un reintento por eventos de foco o conexión.
      if (Date.now() < nextAttemptAt) {
        scheduleRenewal()
        return
      }

      running = true

      const requestController = new AbortController()
      controller = requestController

      const startedAt = Date.now()
      requestTimeout = setTimeout(
        () => {
          nextAttemptAt = Date.now() + RETRY_AFTER_MS
          requestController.abort()
        },
        REQUEST_TIMEOUT_MS,
      )

      try {
        const response = await authApi.refresh({
          token: session!.token,
          locale: localeRef.current,
          signal: requestController.signal,
        })

        if (disposed || requestController.signal.aborted) return

        if (Date.now() >= session!.expiresAt) {
          expire()
          return
        }

        // Usar el inicio de la solicitud evita sumar la latencia al TTL.
        const renewed = createStoredSession(response, startedAt)

        if (renewed.expiresAt <= Date.now()) {
          expire()
          return
        }

        // El estado actualizado creará el siguiente ciclo.
        disposed = true
        clearTimeout(renewalTimer)
        clearTimeout(expirationTimer)

        onRenewed(session!, renewed)
      } catch (error) {
        if (disposed) return

        if (Date.now() >= session!.expiresAt) {
          expire()
          return
        }

        const retryable =
          requestController.signal.aborted ||
          (
            error instanceof ApiError &&
            (
              error.kind === 'network' ||
              error.status === 429 ||
              error.status >= 500
            )
          )

        // Incluye 401, 403 y respuestas inválidas.
        if (!retryable) {
          expire()
          return
        }

        const retryAfterSeconds =
          error instanceof ApiError
            ? error.retryAfterSeconds
            : undefined

        const retryDelay = Math.max(
          RETRY_AFTER_MS,
          Number.isFinite(retryAfterSeconds)
            ? retryAfterSeconds! * 1000
            : 0,
        )

        nextAttemptAt = Date.now() + retryDelay
      } finally {
        clearTimeout(requestTimeout)

        if (controller === requestController) {
          controller = null
        }

        running = false

        if (!disposed) scheduleRenewal()
      }
    }

    function checkAfterResume() {
      if (disposed) return

      if (Date.now() >= session!.expiresAt) {
        expire()
        return
      }

      if (document.visibilityState === 'hidden') return

      if (Date.now() >= nextAttemptAt) {
        void renew()
      }
    }

    checkExpiration()
    scheduleRenewal()

    window.addEventListener('focus', checkAfterResume)
    window.addEventListener('online', checkAfterResume)
    document.addEventListener('visibilitychange', checkAfterResume)

    return () => {
      disposed = true
      clearTimeout(renewalTimer)
      clearTimeout(expirationTimer)
      controller?.abort()
      clearTimeout(requestTimeout)

      window.removeEventListener('focus', checkAfterResume)
      window.removeEventListener('online', checkAfterResume)
      document.removeEventListener(
        'visibilitychange',
        checkAfterResume,
      )
    }
  }, [session, onRenewed, onExpired])
}
