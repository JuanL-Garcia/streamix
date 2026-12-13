import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import { resources } from '../../../i18n/resources'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import { ApiError } from '../../../shared/api/ApiError'
import { authApi } from '../api/authApi'
import VerifyEmailPendingPage from '../pages/VerifyEmailPendingPage'
import type { RegisterResponse } from '../types/auth.types'
import RegisterForm from './RegisterForm'

vi.mock('../api/authApi', () => ({ authApi: { register: vi.fn() } }))
const success: RegisterResponse = { code: 'REGISTRATION_PENDING_VERIFICATION', message: 'Check email' }
const password = ' DemoPassword123! '
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
function LocationProbe() {
  const location = useLocation()
  const navigation = useNavigationType()
  return <><span aria-label="test-route">{location.pathname}</span>
    <span aria-label="test-location-state">{JSON.stringify(location.state)}</span>
    <span aria-label="test-navigation">{navigation}</span></>
}
function setup() {
  return render(<StrictMode><I18nProvider initialLocale="es"><MemoryRouter initialEntries={['/register']}>
    <Routes>
      <Route path="/register" element={<><LanguageSelector /><RegisterForm /></>} />
      <Route path="/verify-email/pending" element={<VerifyEmailPendingPage />} />
    </Routes><LocationProbe />
  </MemoryRouter></I18nProvider></StrictMode>)
}
function fill() {
  fireEvent.change(screen.getByLabelText('Nombre de usuario'), { target: { value: ' demo ' } })
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'demo@example.test' } })
  fireEvent.change(screen.getByLabelText('Contraseña', { exact: true }), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: password } })
  fireEvent.click(screen.getByRole('checkbox', { name: /Acepto/ }))
}
async function submit() {
  const form = screen.getByRole('button', { name: /Crear cuenta|Create account/ }).closest('form')!
  await act(async () => fireEvent.submit(form))
}

describe('RegisterForm: envío y navegación', () => {
  const register = vi.mocked(authApi.register)
  let savedLocale: string | null
  let savedLang: string
  let savedDir: string
  let savedSession: string | null
  beforeEach(() => {
    savedLocale = localStorage.getItem('streamix.interfaceLocale')
    savedSession = sessionStorage.getItem('streamix.authSession')
    savedLang = document.documentElement.lang
    savedDir = document.documentElement.dir
    register.mockReset()
    vi.useFakeTimers()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    if (savedLocale === null) localStorage.removeItem('streamix.interfaceLocale')
    else localStorage.setItem('streamix.interfaceLocale', savedLocale)
    if (savedSession === null) sessionStorage.removeItem('streamix.authSession')
    else sessionStorage.setItem('streamix.authSession', savedSession)
    document.documentElement.lang = savedLang
    document.documentElement.dir = savedDir
  })

  it.each(['es', 'en'] as const)('envía únicamente datos de registro con idioma %s', async (locale) => {
    register.mockResolvedValue(success)
    setup()
    fill()
    const input = screen.getByLabelText('Contraseña', { exact: true }) as HTMLInputElement
    const confirmation = screen.getByLabelText('Confirmar contraseña') as HTMLInputElement
    if (locale === 'en') fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } })
    await submit()
    expect(register).toHaveBeenCalledTimes(1)
    expect(register.mock.calls[0]).toEqual([
      { username: 'demo', email: 'demo@example.test', password, interfaceLocale: locale },
      { locale, signal: expect.any(AbortSignal) },
    ])
    expect(screen.getByLabelText('test-route')).toHaveTextContent('/verify-email/pending')
    expect(screen.getByLabelText('test-navigation')).toHaveTextContent('REPLACE')
    expect(screen.getByLabelText('test-location-state')).toHaveTextContent('null')
    expect(input.value).toBe('')
    expect(confirmation.value).toBe('')
    expect(sessionStorage.getItem('streamix.authSession')).toBe(savedSession)
  })

  it('bloquea campos y doble envío mientras está pendiente', async () => {
    const pending = deferred<RegisterResponse>()
    register.mockReturnValue(pending.promise)
    setup(); fill()
    const form = screen.getByRole('button', { name: 'Crear cuenta' }).closest('form')!
    await act(async () => { fireEvent.submit(form); fireEvent.submit(form) })
    expect(register).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Nombre de usuario')).toBeDisabled()
    expect(screen.getByLabelText('Correo electrónico')).toBeDisabled()
    expect(screen.getByLabelText('Contraseña', { exact: true })).toBeDisabled()
    expect(screen.getByLabelText('Confirmar contraseña')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Creando cuenta…' })).toBeDisabled()
    await act(async () => pending.resolve(success))
  })

  it('captura el idioma al enviar aunque cambie mientras espera', async () => {
    const pending = deferred<RegisterResponse>()
    register.mockReturnValue(pending.promise)
    setup(); fill(); await submit()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } })
    expect(register.mock.calls[0][0].interfaceLocale).toBe('es')
    expect(register.mock.calls[0][1].locale).toBe('es')
    await act(async () => pending.resolve(success))
    expect(screen.getByRole('heading', { name: resources.en.auth.pendingTitle })).toBeInTheDocument()
  })

  it.each([
    ['empty', 'auth.usernameRequired'], ['mismatch', 'auth.passwordsMismatch'],
    ['short', 'auth.passwordInvalid'], ['bytes', 'auth.passwordInvalid'],
    ['null', 'auth.passwordInvalid'], ['terms', 'auth.termsRequired'],
  ] as const)('no envía datos inválidos: %s', async (scenario, messageKey) => {
    setup(); fill()
    if (scenario === 'empty') fireEvent.change(screen.getByLabelText('Nombre de usuario'), { target: { value: '' } })
    if (scenario === 'mismatch') fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'Different123!' } })
    if (scenario === 'short' || scenario === 'bytes' || scenario === 'null') {
      const value = scenario === 'short' ? '123' : scenario === 'bytes' ? '😀'.repeat(19) : 'Password\0Demo123!'
      fireEvent.change(screen.getByLabelText('Contraseña', { exact: true }), { target: { value } })
      fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value } })
    }
    if (scenario === 'terms') fireEvent.click(screen.getByRole('checkbox', { name: /Acepto/ }))
    await submit()
    expect(register).not.toHaveBeenCalled()
    expect(screen.getByText(resources.es.auth[messageKey.slice(5) as keyof typeof resources.es.auth])).toBeInTheDocument()
    expect(screen.getByLabelText('test-route')).toHaveTextContent('/register')
  })

  it('asocia correo duplicado al campo y conserva datos para corregir', async () => {
    register.mockRejectedValue(new ApiError({ kind: 'http', status: 409, code: 'EMAIL_ALREADY_REGISTERED', message: 'Duplicate' }))
    setup(); fill(); await submit()
    expect(screen.getByLabelText('Correo electrónico')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Correo electrónico')).toHaveFocus()
    expect(screen.getByLabelText('Contraseña', { exact: true })).toHaveValue(password)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'en' } })
    expect(screen.getAllByText(resources.en.auth.emailExists).length).toBeGreaterThan(0)
    expect(register).toHaveBeenCalledTimes(1)
  })

  it('muestra errores 422 por campo y error del idioma sin exponer texto del servidor', async () => {
    register.mockRejectedValue(new ApiError({ kind: 'http', status: 422, code: 'VALIDATION_ERROR', message: 'Sensitive server detail',
      fieldErrors: { username: 'Invalid', email: 'Invalid', password: 'Invalid', interfaceLocale: 'Invalid' } }))
    setup(); fill(); await submit()
    for (const label of ['Nombre de usuario', 'Correo electrónico', 'Contraseña']) {
      expect(screen.getByLabelText(label, { exact: true })).toHaveAttribute('aria-invalid', 'true')
    }
    expect(screen.getByText(resources.es.auth.interfaceLocaleInvalid)).toBeInTheDocument()
    expect(screen.queryByText('Sensitive server detail')).not.toBeInTheDocument()
  })

  it.each([
    { kind: 'network' as const, status: 0 },
    { kind: 'response' as const, status: 201 },
    { kind: 'http' as const, status: 500 },
  ])('presenta resultado incierto sin reintentar: $kind $status', async ({ kind, status }) => {
    register.mockRejectedValue(new ApiError({ kind, status, code: 'FAILED', message: 'Failure' }))
    setup(); fill(); await submit()
    expect(screen.getByText(resources.es.auth.registrationUncertain)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled()
    expect(register).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('test-route')).toHaveTextContent('/register')
  })

  it('timeout aborta, desbloquea y muestra resultado incierto', async () => {
    register.mockImplementation((_payload, { signal }) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')), { once: true })
    }))
    setup(); fill(); await submit()
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(register.mock.calls[0][1].signal?.aborted).toBe(true)
    expect(screen.getByText(resources.es.auth.registrationUncertain)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled()
    expect(register).toHaveBeenCalledTimes(1)
  })

  it('desmontaje aborta y descarta éxito tardío, limpiando temporizadores', async () => {
    const pending = deferred<RegisterResponse>()
    register.mockReturnValue(pending.promise)
    const view = setup(); fill(); await submit()
    const signal = register.mock.calls[0][1].signal
    view.unmount()
    expect(signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => pending.resolve(success))
    expect(screen.queryByRole('heading', { name: resources.es.auth.pendingTitle })).not.toBeInTheDocument()
  })
})
