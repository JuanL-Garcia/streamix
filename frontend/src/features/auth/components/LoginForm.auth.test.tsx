import { MemoryRouter } from 'react-router'
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import { resources } from '../../../i18n/resources'
import { ApiError } from '../../../shared/api/ApiError'
import { authApi } from '../api/authApi'
import AuthProvider from '../context/AuthProvider'
import { useAuth } from '../hooks/useAuth'
import type { AuthUser, SessionResponse } from '../types/auth.types'
import LoginForm from './LoginForm'

vi.mock('../api/authApi', () => ({ authApi: { login: vi.fn(), me: vi.fn(), refresh: vi.fn(), updateInterfaceLocale: vi.fn() } }))

const key = 'streamix.authSession'
const account: AuthUser = {
  id: 123, email: 'demo@example.test', roles: ['ROLE_USER'],
  preferences: { interfaceLocale: 'en', preferredAudioLocale: 'ja', preferredSubtitleLocale: 'es', subtitlesEnabled: true },
  createdAt: null,
}

function session(): SessionResponse {
  return {
    token: 'test-token', expires_in: 3600,
    session: { id: 123, expiresAt: new Date(Date.now() + 3600_000).toISOString() },
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function Probe() {
  const { state } = useAuth()
  return <><span aria-label="state">{state.status}</span><span aria-label="user">{state.user?.id ?? ''}</span></>
}

function setup() {
  return render(
    <StrictMode>
      <I18nProvider initialLocale="es">
        <MemoryRouter><AuthProvider><LoginForm /><Probe /></AuthProvider></MemoryRouter>
      </I18nProvider>
    </StrictMode>,
  )
}

async function fillLogin() {
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByLabelText('state')).toHaveTextContent('anonymous'))
  await user.type(screen.getByLabelText('Correo electrónico'), 'demo@example.test')
  await user.type(screen.getByLabelText('Contraseña', { exact: true }), 'ClaveDemo123!')
  return user
}

describe('LoginForm con AuthProvider', () => {
  const loginMock = vi.mocked(authApi.login)
  const meMock = vi.mocked(authApi.me)
  let savedSession: string | null
  let savedLocale: string | null
  let savedLang: string
  let savedDir: string

  beforeEach(() => {
    savedSession = sessionStorage.getItem(key)
    savedLocale = localStorage.getItem('streamix.interfaceLocale')
    savedLang = document.documentElement.lang
    savedDir = document.documentElement.dir
    sessionStorage.removeItem(key)
    loginMock.mockReset()
    meMock.mockReset()
    vi.mocked(authApi.refresh).mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    if (savedSession === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, savedSession)
    if (savedLocale === null) localStorage.removeItem('streamix.interfaceLocale')
    else localStorage.setItem('streamix.interfaceLocale', savedLocale)
    document.documentElement.lang = savedLang
    document.documentElement.dir = savedDir
  })

  it('solo autentica después de /me y aplica el idioma de la cuenta', async () => {
    const pending = deferred<AuthUser>()
    loginMock.mockResolvedValue(session())
    meMock.mockReturnValue(pending.promise)
    setup()
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(meMock).toHaveBeenCalledTimes(1))
    expect(screen.getByLabelText('state')).toHaveTextContent('checking')
    expect(screen.getByLabelText('user')).toBeEmptyDOMElement()
    await act(async () => { pending.resolve(account) })
    await waitFor(() => expect(screen.getByLabelText('state')).toHaveTextContent('authenticated'))
    expect(screen.getByLabelText('user')).toHaveTextContent('123')
    expect(screen.getByRole('status')).toHaveTextContent(resources.en.auth.loginSuccess)
    expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ token: 'test-token', version: 1 })
    expect(sessionStorage.getItem(key)).not.toContain('ClaveDemo123!')
    expect(document.documentElement.lang).toBe('en')
  })

  it.each([
    [401, 'INVALID_CREDENTIALS', 'invalidCredentials'],
    [403, 'EMAIL_NOT_VERIFIED', 'emailNotVerified'],
  ] as const)('gestiona login %s %s', async (status, code, messageKey) => {
    loginMock.mockRejectedValue(new ApiError({ kind: 'http', status, code, message: 'Server message' }))
    setup()
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(resources.es.auth[messageKey]))
    expect(screen.getByLabelText('state')).toHaveTextContent('anonymous')
    expect(meMock).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled()
  })

  it('permite repetir login tras un fallo de red', async () => {
    loginMock
      .mockRejectedValueOnce(new ApiError({ kind: 'network', status: 0, code: 'NETWORK_ERROR', message: 'Network failed' }))
      .mockResolvedValueOnce(session())
    meMock.mockResolvedValue(account)
    setup()
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(resources.es.auth.networkError))
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(screen.getByLabelText('state')).toHaveTextContent('authenticated'))
    expect(loginMock).toHaveBeenCalledTimes(2)
  })

  it('bloquea doble envío y campos mientras hay login pendiente', async () => {
    const pending = deferred<SessionResponse>()
    loginMock.mockReturnValue(pending.promise)
    meMock.mockResolvedValue(account)
    setup()
    const user = await fillLogin()
    const input = screen.getByLabelText('Correo electrónico')
    const form = input.closest('form')!
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    expect(input).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Iniciando sesión…' })).toBeDisabled()
    fireEvent.submit(form)
    expect(loginMock).toHaveBeenCalledTimes(1)
    await act(async () => { pending.resolve(session()) })
    await waitFor(() => expect(screen.getByLabelText('state')).toHaveTextContent('authenticated'))
  })

  it('reintenta /me sin volver a enviar las credenciales', async () => {
    loginMock.mockResolvedValue(session())
    meMock
      .mockRejectedValueOnce(new ApiError({ kind: 'network', status: 0, code: 'NETWORK_ERROR', message: 'Network failed' }))
      .mockResolvedValueOnce(account)
    setup()
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(resources.es.auth.networkError))
    expect(screen.getByLabelText('state')).toHaveTextContent('checking')
    await user.click(screen.getByRole('button', { name: 'Reintentar comprobación' }))
    await waitFor(() => expect(screen.getByLabelText('state')).toHaveTextContent('authenticated'))
    expect(loginMock).toHaveBeenCalledTimes(1)
    expect(meMock).toHaveBeenCalledTimes(2)
  })

  it('autentica en memoria si la escritura del token está bloqueada', async () => {
    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, name: string, value: string) {
      if (name === key) throw new Error('blocked')
      originalSetItem.call(this, name, value)
    })
    loginMock.mockResolvedValue(session())
    meMock.mockResolvedValue(account)
    setup()
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(screen.getByLabelText('state')).toHaveTextContent('authenticated'))
    expect(screen.getByText(resources.en.auth.memorySession)).toBeInTheDocument()
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('descarta un login que responde después del desmontaje', async () => {
    const pending = deferred<SessionResponse>()
    loginMock.mockReturnValue(pending.promise)
    const view = setup()
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    const signal = loginMock.mock.calls[0][1].signal
    view.unmount()
    expect(signal?.aborted).toBe(true)
    await act(async () => { pending.resolve(session()) })
    expect(meMock).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(key)).toBeNull()
  })
})
