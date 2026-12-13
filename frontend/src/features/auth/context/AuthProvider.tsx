import type { PendingVerification } from '../types/verification.types'
import { readPendingVerification } from '../api/readPendingVerification'
import { httpRequest } from '../../../shared/api/httpClient'
import type { PrivateRequest, PrivateRequestOptions } from '../types/privateRequest.types'
import type { InterfaceLocale } from '../../../i18n/locales'
import type { TranslationKey } from '../../../i18n/resources'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import {
  defaultLocale,
  resolveInterfaceLocale,
} from '../../../i18n/locales'
import { useI18n } from '../../../i18n/useI18n'
import { ApiError } from '../../../shared/api/ApiError'
import { authApi } from '../api/authApi'
import { mapAuthError } from '../api/mapAuthError'
import {
  clearStoredSession,
  isSessionExpired,
  readStoredSession,
  createStoredSession,
  writeStoredSession,
} from '../session/sessionStorage'
import { AuthContext } from './AuthContext'
import type { AuthUser, LoginPayload } from '../types/auth.types'
import type {
  AuthState,
  StoredSession,
} from '../types/session.types'
import { useSessionRenewal } from '../hooks/useSessionRenewal'

type AuthProviderProps = {
  children: ReactNode
}

const initialState: AuthState = {
  status: 'checking',
  user: null,
  session: null,
  errorKey: null,
}



export default function AuthProvider({
  children,
}: AuthProviderProps) {
  const { locale, setLocale } = useI18n()

  const [state, setState] = useState<AuthState>(initialState)
  const [persistenceAvailable, setPersistenceAvailable] =
    useState(true)

  const mountedRef = useRef(false)
  const requestIdRef = useRef(0)
  const controllerRef = useRef<AbortController | null>(null)
  const localeRef = useRef(locale)

  const [isLoggingIn, setIsLoggingIn] = useState(false)

  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const logoutPendingRef = useRef(false)
  const logoutControllerRef = useRef<AbortController | null>(null)

  const loginPendingRef = useRef(false)
  const candidateRef = useRef<StoredSession | null>(null)

  // Cambiar el idioma no vuelve a consultar /me.
  useEffect(() => {
    localeRef.current = locale
  }, [locale])

  const [isSavingInterfaceLocale, setIsSavingInterfaceLocale] = useState(false)
  const [interfaceLocaleErrorKey, setInterfaceLocaleErrorKey] = useState<TranslationKey | null>(null)
  const preferencesControllerRef = useRef<AbortController | null>(null)
  const preferencesTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const cancelInterfaceLocaleSave = useCallback(() => {
    preferencesControllerRef.current?.abort()
    preferencesControllerRef.current = null
    clearTimeout(preferencesTimeoutRef.current)
    setIsSavingInterfaceLocale(false)
    setInterfaceLocaleErrorKey(null)
  }, [])
  const privateControllersRef = useRef(new Set<AbortController>())

  const cancelPrivateRequests = useCallback(() => {
    for (const controller of privateControllersRef.current) controller.abort()
    privateControllersRef.current.clear()
  }, [])
  const [pendingVerification, setPendingVerification] = useState<PendingVerification | null>(null)
  const clearPendingVerification = useCallback(() => {
    setPendingVerification(null)
  }, [])

  useEffect(() => {
    if (!pendingVerification) return
    const timeout = setTimeout(() => setPendingVerification(null),
      Math.max(0, pendingVerification.expiresAt - Date.now()))
    return () => clearTimeout(timeout)
  }, [pendingVerification])
  const retrySession = useCallback(async (
    incomingSession?: StoredSession,
  ) => {
    if (!mountedRef.current || logoutPendingRef.current) return

    // Un reintento externo no debe interrumpir un login en curso
    if(loginPendingRef.current && !incomingSession) return

    clearPendingVerification()
    cancelInterfaceLocaleSave()
    cancelPrivateRequests()

    // Una nueva comprobación invalida la respuesta de la anterior.
    const requestId = ++requestIdRef.current

    controllerRef.current?.abort()

    const controller = new AbortController()
    controllerRef.current = controller

    const isCurrentRequest = () =>
      mountedRef.current &&
      requestId === requestIdRef.current &&
      !controller.signal.aborted

    setState({
      status: 'checking',
      user: null,
      session: null,
      errorKey: null,
    })

    const memoryCandidate = incomingSession ?? candidateRef.current

    const stored = memoryCandidate
      ? { kind: 'available' as const, session: memoryCandidate }
      : readStoredSession()

    if (stored.kind === 'unavailable') {
      setPersistenceAvailable(false)
      setState({
        status: 'anonymous',
        user: null,
        session: null,
        errorKey: 'auth.sessionStorageUnavailable',
      })
      return
    }

    if (!memoryCandidate) {
      setPersistenceAvailable(true)
    }

    if (stored.kind === 'empty' || stored.kind === 'invalid') {
      if (stored.kind === 'invalid') {
        setPersistenceAvailable(clearStoredSession())
      }

      setState({
        status: 'anonymous',
        user: null,
        session: null,
        errorKey: null,
      })
      return
    }

    const candidate = stored.session

    candidateRef.current = candidate

    if (isSessionExpired(candidate)) {
      candidateRef.current = null
      setPersistenceAvailable(clearStoredSession())
      setState({
        status: 'anonymous',
        user: null,
        session: null,
        errorKey: 'auth.sessionExpired',
      })
      return
    }

    try {
      const user = await authApi.me({
        locale: localeRef.current,
        token: candidate.token,
        signal: controller.signal,
      })

      if (!isCurrentRequest()) return

      // Puede haber vencido mientras esperábamos la respuesta.
      if (isSessionExpired(candidate)) {
        candidateRef.current = null
        setPersistenceAvailable(clearStoredSession())
        setState({
          status: 'anonymous',
          user: null,
          session: null,
          errorKey: 'auth.sessionExpired',
        })
        return
      }

      const accountLocale =
        resolveInterfaceLocale(user.preferences.interfaceLocale) ??
        defaultLocale

      // Solo cambia el idioma de interfaz del proveedor.
      setLocale(accountLocale)

      setState({
        status: 'authenticated',
        user,
        session: candidate,
        errorKey: null,
      })
    } catch (error) {
      if (!isCurrentRequest()) return

      if (
        error instanceof ApiError &&
        error.kind === 'http' &&
        error.status === 401
      ) {
        candidateRef.current = null
        setPersistenceAvailable(clearStoredSession())

        setState({
          status: 'anonymous',
          user: null,
          session: null,
          errorKey: 'auth.sessionExpired',
        })
        return
      }

      const localized = mapAuthError(error, 'session')

      if (!localized) return

      // Conserva el token candidato para permitir reintentar.
      // No presenta datos privados ni declara autenticación.
      setState({
        status: 'checking',
        user: null,
        session: null,
        errorKey: localized.messageKey,
      })
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }, [setLocale, cancelInterfaceLocaleSave, cancelPrivateRequests, clearPendingVerification])

  const login = useCallback(async (payload: LoginPayload) => {
    if (!mountedRef.current || loginPendingRef.current || logoutPendingRef.current) {
      throw new DOMException('Operation cancelled.', 'AbortError')
    }

    if (state.status !== 'anonymous') {
      throw new TypeError('Login requires an anonymous state.')
    }

    clearPendingVerification()
    loginPendingRef.current = true
    setIsLoggingIn(true)

    const requestId = ++requestIdRef.current

    controllerRef.current?.abort()

    const controller = new AbortController()
    controllerRef.current = controller

    const isCurrentRequest = () =>
      mountedRef.current &&
      requestId === requestIdRef.current &&
      !controller.signal.aborted

    setState({
      status: 'anonymous',
      user: null,
      session: null,
      errorKey: null,
    })

    try {
      const response = await authApi.login(payload, {
        locale: localeRef.current,
        signal: controller.signal,
      })

      if (!isCurrentRequest()) {
        throw new DOMException('Operation cancelled.', 'AbortError')
      }

      const candidate = createStoredSession(response)

      candidateRef.current = candidate

      const persistence = writeStoredSession(candidate)

      setPersistenceAvailable(persistence.kind === 'saved')

      // Solo /me puede confirmar el usuario y autenticar el estado.
      // Si falla la red, retrySession conserva el candidato y el error.
      await retrySession(candidate)
    } catch (error) {
      if (!isCurrentRequest()) {
        throw new DOMException('Operation cancelled.', 'AbortError')
      }
      const verification = readPendingVerification(error)
      if (verification) {
        setPendingVerification(verification)
        return
      }
      throw error
    } finally {
      loginPendingRef.current = false

      if (mountedRef.current) {
        setIsLoggingIn(false)
      }

      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }, [retrySession, state.status, clearPendingVerification])

  useEffect(() => {
    mountedRef.current = true
    let disposed = false

    // Inicia después del montaje y permite limpiar el primer efecto
    // de StrictMode antes de comenzar la solicitud.
    void Promise.resolve().then(() => {
      if (!disposed) return retrySession()
    })

    return () => {
      disposed = true
      mountedRef.current = false
      requestIdRef.current += 1
      controllerRef.current?.abort()
      controllerRef.current = null
      cancelPrivateRequests()
      logoutControllerRef.current?.abort()
      preferencesControllerRef.current?.abort()
      preferencesControllerRef.current = null
      clearTimeout(preferencesTimeoutRef.current)
    }
  }, [retrySession, cancelPrivateRequests])

  const logout = useCallback(async () => {
    if (!mountedRef.current || logoutPendingRef.current) return
    clearPendingVerification()
    cancelInterfaceLocaleSave()
    cancelPrivateRequests()
    logoutPendingRef.current = true
    setIsLoggingOut(true)
    const candidate = candidateRef.current
    candidateRef.current = null
    requestIdRef.current += 1
    controllerRef.current?.abort()
    controllerRef.current = null
    setPersistenceAvailable(clearStoredSession())
    setState({ status: 'anonymous', user: null, session: null, errorKey: null })
    const controller = new AbortController()
    logoutControllerRef.current = controller
    const timeout = setTimeout(() => controller.abort(), 10_000)
    try {
      if (candidate) {
        await authApi.logout({ token: candidate.token, locale: localeRef.current, signal: controller.signal })
      }
    } catch (error) {
      // A 401 means this session is already unusable. Network failure does not confirm revocation.
      if (mountedRef.current && !(error instanceof ApiError && error.kind === 'http' && error.status === 401)) {
        setState({ status: 'anonymous', user: null, session: null, errorKey: 'auth.logoutLocalOnly' })
      }
    } finally {
      clearTimeout(timeout)
      logoutPendingRef.current = false
      if (logoutControllerRef.current === controller) logoutControllerRef.current = null
      if (mountedRef.current) setIsLoggingOut(false)
    }
  }, [cancelInterfaceLocaleSave, cancelPrivateRequests, clearPendingVerification])

  const acceptRenewedSession = useCallback((
    previous: StoredSession,
    renewed: StoredSession,
  ) => {
    if (
      !mountedRef.current ||
      logoutPendingRef.current ||
      candidateRef.current !== previous ||
      isSessionExpired(previous) ||
      isSessionExpired(renewed)
    ) {
      return
    }

    candidateRef.current = renewed

    const persistence = writeStoredSession(renewed)
    setPersistenceAvailable(persistence.kind === 'saved')

    setState((current) => {
      if (
        current.status !== 'authenticated' ||
        current.session !== previous
      ) {
        return current
      }

      return {
        ...current,
        session: renewed,
      }
    })
  }, [])

  const expireSession = useCallback((expired: StoredSession) => {
    if (
      !mountedRef.current ||
      logoutPendingRef.current ||
      candidateRef.current !== expired
    ) {
      return
    }

    clearPendingVerification()
    cancelInterfaceLocaleSave()
    cancelPrivateRequests()
    candidateRef.current = null
    requestIdRef.current += 1

    controllerRef.current?.abort()
    controllerRef.current = null

    setPersistenceAvailable(clearStoredSession())

    setState({
      status: 'anonymous',
      user: null,
      session: null,
      errorKey: 'auth.sessionExpired',
    })
  }, [cancelInterfaceLocaleSave, cancelPrivateRequests, clearPendingVerification])

  useSessionRenewal({
    session:
      state.status === 'authenticated'
        ? state.session
        : null,
    locale,
    onRenewed: acceptRenewedSession,
    onExpired: expireSession,
  })

  const saveInterfaceLocale = useCallback(async (selectedLocale: InterfaceLocale) => {
    if (!mountedRef.current || logoutPendingRef.current ||
      state.status !== 'authenticated' || preferencesControllerRef.current) return

    const session = candidateRef.current
    if (!session || isSessionExpired(session)) {
      if (session) expireSession(session)
      return
    }
    const userId = state.user.id
    const generation = requestIdRef.current
    const controller = new AbortController()
    preferencesControllerRef.current = controller
    setIsSavingInterfaceLocale(true)
    setInterfaceLocaleErrorKey(null)
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 10_000)
    preferencesTimeoutRef.current = timeout

    const isCurrentRequest = () => mountedRef.current && !logoutPendingRef.current &&
      requestIdRef.current === generation && preferencesControllerRef.current === controller &&
      candidateRef.current !== null

    try {
      const updatedUser = await authApi.updateInterfaceLocale(selectedLocale, {
        token: session.token, locale: selectedLocale, signal: controller.signal,
      })
      if (!isCurrentRequest()) return
      if (timedOut) {
        setInterfaceLocaleErrorKey('auth.interfaceLocaleSaveFailed')
        return
      }
      if (controller.signal.aborted) return
      if (updatedUser.id !== userId || updatedUser.preferences.interfaceLocale !== selectedLocale) {
        setInterfaceLocaleErrorKey('auth.interfaceLocaleSaveFailed')
        return
      }
      setState((current) => {
        // The updater may run after finally clears the controller reference.
        if (!mountedRef.current || requestIdRef.current !== generation ||
          !candidateRef.current || current.status !== 'authenticated' || current.user.id !== userId) return current
        return { ...current, user: { ...current.user, preferences: {
          ...current.user.preferences, interfaceLocale: selectedLocale,
        } } }
      })
    } catch (error) {
      if (!isCurrentRequest()) return
      if (!timedOut && controller.signal.aborted) return
      if (error instanceof ApiError && error.kind === 'http' && error.status === 401) {
        const currentSession = candidateRef.current
        if (currentSession && currentSession.token === session.token) {
          expireSession(currentSession)
          return
        }
      }
      setInterfaceLocaleErrorKey('auth.interfaceLocaleSaveFailed')
    } finally {
      clearTimeout(timeout)
      if (preferencesControllerRef.current === controller) {
        preferencesControllerRef.current = null
        preferencesTimeoutRef.current = undefined
        if (mountedRef.current) setIsSavingInterfaceLocale(false)
      }
    }
  }, [state, expireSession])
  const privateRequest = useCallback<PrivateRequest>(
    async <T = unknown,>(path: string, options: PrivateRequestOptions = {}) => {
      const session = candidateRef.current
      if (!mountedRef.current || logoutPendingRef.current ||
        state.status !== 'authenticated' || !session || session !== state.session) {
        throw new DOMException('No active authenticated session.', 'AbortError')
      }
      if (isSessionExpired(session)) {
        expireSession(session)
        throw new DOMException('Session expired.', 'AbortError')
      }
      const generation = requestIdRef.current
      const controller = new AbortController()
      const externalSignal = options.signal
      if (externalSignal?.aborted) throw externalSignal.reason
      const abortFromCaller = () => controller.abort(externalSignal?.reason)
      externalSignal?.addEventListener('abort', abortFromCaller, { once: true })
      privateControllersRef.current.add(controller)

      const assertRequestIsActive = () => {
        if (controller.signal.aborted) throw controller.signal.reason
        if (!mountedRef.current || logoutPendingRef.current ||
          requestIdRef.current !== generation || !candidateRef.current) {
          throw new DOMException('Session changed.', 'AbortError')
        }
      }
      try {
        const result = await httpRequest<T>(path, {
          ...options, locale: localeRef.current,
          token: session.token, signal: controller.signal,
        })
        assertRequestIsActive()
        return result
      } catch (error) {
        assertRequestIsActive()
        if (error instanceof ApiError && error.kind === 'http' && error.status === 401) {
          const currentSession = candidateRef.current
          if (currentSession && currentSession.token === session.token) expireSession(currentSession)
        }
        throw error
      } finally {
        externalSignal?.removeEventListener('abort', abortFromCaller)
        privateControllersRef.current.delete(controller)
      }
    }, [state, expireSession],
  )
  const acceptPlaybackPreferences = useCallback((user: AuthUser) => {
    if (!mountedRef.current || logoutPendingRef.current || !candidateRef.current) return
    setState(current => current.status === 'authenticated' && current.user.id === user.id
      ? { ...current, user: { ...current.user, preferences: { ...current.user.preferences,
          preferredAudioLocale: user.preferences.preferredAudioLocale,
          preferredSubtitleLocale: user.preferences.preferredSubtitleLocale,
          subtitlesEnabled: user.preferences.subtitlesEnabled,
          ...(typeof user.preferences.adultContentEnabled === 'boolean' ? { adultContentEnabled: user.preferences.adultContentEnabled } : {}),
        } } } : current)
  }, [])
  const contextValue = useMemo(
    () => ({
      state,
      persistenceAvailable,
      pendingVerification,
      clearPendingVerification,
      privateRequest,
      acceptPlaybackPreferences,
      isSavingInterfaceLocale,
      interfaceLocaleErrorKey,
      saveInterfaceLocale,
      isLoggingIn,
      isLoggingOut,
      logout,
      login,
      retrySession,
    }),
    [
      state,
      persistenceAvailable,
      pendingVerification,
      clearPendingVerification,
      privateRequest,
      acceptPlaybackPreferences,
      isSavingInterfaceLocale,
      interfaceLocaleErrorKey,
      saveInterfaceLocale,
      isLoggingIn,
      isLoggingOut,
      logout,
      login,
      retrySession,
    ],
  )

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}
