import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../i18n/I18nProvider'
import { resources } from '../i18n/resources'
import { ApiError } from '../shared/api/ApiError'
import { authApi } from '../features/auth/api/authApi'
import AuthProvider from '../features/auth/context/AuthProvider'
import { useAuth } from '../features/auth/hooks/useAuth'
import type { ResendVerificationResponse } from '../features/auth/types/auth.types'
import AppRoutes from './AppRoutes'
vi.mock('../features/auth/api/authApi', () => ({ authApi: { login: vi.fn(), me: vi.fn(), resendVerification: vi.fn() } }))
const context = { status: 'unverified', username: 'Cuenta Demo', maskedEmail: 'dem***unt@gma***.com', contextToken: 'a'.repeat(64), expiresIn: 600 }
const accepted: ResendVerificationResponse = { code: 'VERIFICATION_RESEND_REQUESTED', message: 'Accepted' }
function rejection(status = 403, code = 'EMAIL_NOT_VERIFIED') {
  return new ApiError({ kind: 'http', status, code, message: 'Not verified', verification: context })
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
function Probe() {
  const { state, pendingVerification } = useAuth()
  const location = useLocation()
  return <><span aria-label="test-state">{state.status}</span><span aria-label="test-route">{location.pathname}{location.search}</span>
    <span aria-label="test-context">{pendingVerification ? 'present' : 'empty'}</span></>
}
async function setup(path = '/login') {
  await act(async () => { render(<StrictMode><I18nProvider initialLocale="es"><MemoryRouter initialEntries={[path]}>
    <AuthProvider><AppRoutes /><Probe /></AuthProvider>
  </MemoryRouter></I18nProvider></StrictMode>) })
}
async function login() {
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'demo@example.test' } })
  fireEvent.change(screen.getByLabelText('Contraseña', { exact: true }), { target: { value: 'Password123!' } })
  await act(async () => fireEvent.submit(screen.getByRole('button', { name: 'Iniciar sesión' }).closest('form')!))
}
async function clickResend() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: resources.es.auth.resendVerification })))
}
describe('Cuenta pendiente y reenvío contextual', () => {
  let oldSession: string | null
  let oldLocale: string | null
  let lang: string
  let dir: string
  beforeEach(() => {
    oldSession = sessionStorage.getItem('streamix.authSession')
    oldLocale = localStorage.getItem('streamix.interfaceLocale')
    lang = document.documentElement.lang; dir = document.documentElement.dir
    sessionStorage.removeItem('streamix.authSession')
    vi.useFakeTimers()
    vi.mocked(authApi.login).mockReset().mockRejectedValue(rejection())
    vi.mocked(authApi.me).mockReset()
    vi.mocked(authApi.resendVerification).mockReset()
  })
  afterEach(() => {
    cleanup(); vi.useRealTimers()
    if (oldSession === null) sessionStorage.removeItem('streamix.authSession')
    else sessionStorage.setItem('streamix.authSession', oldSession)
    if (oldLocale === null) localStorage.removeItem('streamix.interfaceLocale')
    else localStorage.setItem('streamix.interfaceLocale', oldLocale)
    document.documentElement.lang = lang; document.documentElement.dir = dir
  })
  it('credenciales incorrectas permanecen en login sin datos de cuenta', async () => {
    vi.mocked(authApi.login).mockRejectedValue(rejection(401, 'INVALID_CREDENTIALS'))
    await setup(); await login()
    expect(screen.getByText(resources.es.auth.invalidCredentials)).toBeInTheDocument()
    expect(screen.queryByText(context.username)).not.toBeInTheDocument()
    expect(screen.getByLabelText('test-context')).toHaveTextContent('empty')
  })
  it('muestra cuenta censurada sin autenticar, almacenar contexto ni reenviar automáticamente', async () => {
    await setup(); await login()
    expect(screen.getByRole('heading', { name: resources.es.auth.unverifiedTitle })).toBeInTheDocument()
    expect(screen.getByText(context.username)).toBeInTheDocument()
    expect(screen.getByText(context.maskedEmail)).toBeInTheDocument()
    expect(screen.getByLabelText('test-state')).toHaveTextContent('anonymous')
    expect(screen.getByLabelText('test-route')).toHaveTextContent(/^\/verify-email\/unverified$/)
    expect(sessionStorage.getItem('streamix.authSession')).toBeNull()
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(context.contextToken)
    expect(authApi.me).not.toHaveBeenCalled()
    expect(authApi.resendVerification).not.toHaveBeenCalled()
  })
  it('confirma reenvío una sola vez con token y muestra mensaje genérico', async () => {
    const pending = deferred<ResendVerificationResponse>()
    vi.mocked(authApi.resendVerification).mockReturnValue(pending.promise)
    await setup(); await login(); await clickResend()
    expect(screen.getByRole('button', { name: resources.es.auth.resendingVerification })).toBeDisabled()
    expect(authApi.resendVerification).toHaveBeenCalledTimes(1)
    expect(vi.mocked(authApi.resendVerification).mock.calls[0]).toEqual([context.contextToken, { locale: 'es', signal: expect.any(AbortSignal) }])
    await act(async () => pending.resolve(accepted))
    expect(screen.getByText(resources.es.auth.resendRequested)).toBeInTheDocument()
    expect(screen.getByLabelText('test-state')).toHaveTextContent('anonymous')
    expect(screen.queryByRole('button', { name: resources.es.auth.resendVerification })).not.toBeInTheDocument()
  })
  it('410 elimina contexto y datos personales', async () => {
    vi.mocked(authApi.resendVerification).mockRejectedValue(rejection(410, 'VERIFICATION_CONTEXT_INVALID'))
    await setup(); await login(); await clickResend()
    expect(screen.getByRole('heading', { name: resources.es.auth.verificationContextExpiredTitle })).toBeInTheDocument()
    expect(screen.queryByText(context.username)).not.toBeInTheDocument()
    expect(screen.getByLabelText('test-context')).toHaveTextContent('empty')
  })
  it('429 bloquea hasta Retry-After y no reenvía automáticamente', async () => {
    vi.mocked(authApi.resendVerification).mockRejectedValue(new ApiError({ kind: 'http', status: 429, code: 'RATE_LIMITED', message: 'Wait', retryAfterSeconds: 30 }))
    await setup(); await login(); await clickResend()
    expect(screen.getByRole('button', { name: resources.es.auth.resendVerification })).toBeDisabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(29_000) })
    expect(screen.getByRole('button', { name: resources.es.auth.resendVerification })).toBeDisabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(screen.getByRole('button', { name: resources.es.auth.resendVerification })).toBeEnabled()
    expect(authApi.resendVerification).toHaveBeenCalledTimes(1)
  })
  it('traduce la pantalla y un error visible', async () => {
    vi.mocked(authApi.resendVerification).mockRejectedValue(new Error('Offline'))
    await setup(); await login(); await clickResend()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } })
    expect(screen.getByRole('heading', { name: resources.en.auth.unverifiedTitle })).toBeInTheDocument()
    expect(screen.getByText(resources.en.auth.resendUncertain)).toBeInTheDocument()
  })
  it('timeout aborta y ofrece resultado incierto', async () => {
    vi.mocked(authApi.resendVerification).mockImplementation((_token, { signal }) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')), { once: true })
    }))
    await setup(); await login(); await clickResend()
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(screen.getByText(resources.es.auth.resendUncertain)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: resources.es.auth.resendVerification })).toBeEnabled()
  })
  it('vence localmente y descarta respuesta tardía', async () => {
    const pending = deferred<ResendVerificationResponse>()
    vi.mocked(authApi.resendVerification).mockReturnValue(pending.promise)
    await setup(); await login(); await clickResend()
    const signal = vi.mocked(authApi.resendVerification).mock.calls[0][1].signal
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000) })
    expect(signal?.aborted).toBe(true)
    await act(async () => pending.resolve(accepted))
    expect(screen.getByRole('heading', { name: resources.es.auth.verificationContextExpiredTitle })).toBeInTheDocument()
    expect(screen.queryByText(context.maskedEmail)).not.toBeInTheDocument()
    expect(screen.queryByText(resources.es.auth.resendRequested)).not.toBeInTheDocument()
  })
  it('volver al login borra contexto y aborta la petición', async () => {
    const pending = deferred<ResendVerificationResponse>()
    vi.mocked(authApi.resendVerification).mockReturnValue(pending.promise)
    await setup(); await login(); await clickResend()
    await act(async () => fireEvent.click(screen.getByRole('link', { name: 'Volver al inicio de sesión' })))
    expect(vi.mocked(authApi.resendVerification).mock.calls[0][1].signal?.aborted).toBe(true)
    await act(async () => pending.resolve(accepted))
    expect(screen.getByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(screen.getByLabelText('test-context')).toHaveTextContent('empty')
  })
  it('acceso directo sin contexto no muestra cuenta ni permite reenviar', async () => {
    await setup('/verify-email/unverified')
    expect(screen.getByRole('heading', { name: resources.es.auth.verificationContextExpiredTitle })).toBeInTheDocument()
    expect(screen.queryByText(context.username)).not.toBeInTheDocument()
    expect(authApi.resendVerification).not.toHaveBeenCalled()
  })
  for (const locale of ['es', 'en'] as const) {
    it.each([
      ['success', 'verificationSuccessTitle'],
      ['already_verified', 'verificationAlreadyTitle'],
      ['invalid', 'verificationInvalidTitle'],
      ['expired', 'verificationExpiredTitle'],
      ['unknown-result', 'verificationUnknownTitle'],
    ] as const)(`presenta resultado %s en ${locale} sin autenticar`, async (result, titleKey) => {
      await setup(`/verify-email?result=${result}&locale=${locale}`)
      expect(screen.getByRole('heading', { name: resources[locale].auth[titleKey] })).toBeInTheDocument()
      expect(screen.getByLabelText('test-state')).toHaveTextContent('anonymous')
      expect(authApi.login).not.toHaveBeenCalled()
      expect(authApi.resendVerification).not.toHaveBeenCalled()
      expect(screen.queryByText(context.username)).not.toBeInTheDocument()
    })
  }})
