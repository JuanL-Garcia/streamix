import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../i18n/I18nProvider'
import { useI18n } from '../i18n/useI18n'
import { resources } from '../i18n/resources'
import { ApiError } from '../shared/api/ApiError'
import { authApi } from '../features/auth/api/authApi'
import AuthProvider from '../features/auth/context/AuthProvider'
import { useAuth } from '../features/auth/hooks/useAuth'
import type { AuthUser } from '../features/auth/types/auth.types'
import AppRoutes from './AppRoutes'

vi.mock('../features/auth/api/authApi', () => ({ authApi: {
  me: vi.fn(), refresh: vi.fn(), logout: vi.fn(), updateInterfaceLocale: vi.fn(),
} }))
const key = 'streamix.authSession'
const now = Date.parse('2026-10-15T12:00:00Z')
const account: AuthUser = { id: 42, email: 'preferences@example.test', roles: ['ROLE_USER'],
  preferences: { interfaceLocale: 'es', preferredAudioLocale: 'ja', preferredSubtitleLocale: 'en', subtitlesEnabled: true }, createdAt: null }
function changedUser(locale = 'en'): AuthUser {
  return { ...account, preferences: { ...account.preferences, interfaceLocale: locale } }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}
function Probe() {
  const { state } = useAuth()
  const { setLocale } = useI18n()
  return <><span aria-label="test-user">{JSON.stringify(state.user)}</span>
    <span aria-label="test-token">{state.session?.token}</span>
    <button onClick={() => setLocale('es')}>Idioma local de prueba</button></>
}
async function setup(path = '/', role = 'ROLE_USER', authenticated = true) {
  if (authenticated) sessionStorage.setItem(key, JSON.stringify({ version: 1, token: 'old-token', expiresAt: now + 3600_000 }))
  vi.mocked(authApi.me).mockResolvedValue({ ...account, roles: [role] })
  await act(async () => {
    render(<StrictMode><I18nProvider initialLocale="es"><MemoryRouter initialEntries={[path]}>
      <AuthProvider><AppRoutes /><Probe /></AuthProvider>
    </MemoryRouter></I18nProvider></StrictMode>)
  })
}
async function select(locale: string) {
  // En administración, el selector está dentro de <details>.
  // En login, registro e inicio de usuario está directamente visible.
  if (!screen.queryByRole('combobox', { name: /^(Idioma|Language)$/ })) {
    const summary = document.querySelector('details > summary')

    if (!(summary instanceof HTMLElement)) {
      throw new Error(
        'No se encontró el desplegable de cuenta para abrir el selector.',
      )
    }

    await act(async () => {
      fireEvent.click(summary)
    })
  }

  await act(async () => {
    fireEvent.change(screen.getByRole('combobox', { name: /^(Idioma|Language)$/ }), {
      target: { value: locale },
    })
  })
}
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
function unauthorized() {
  return new ApiError({ kind: 'http', status: 401, code: 'UNAUTHORIZED', message: 'Expired' })
}

describe('Preferencia de idioma autenticada', () => {
  const save = vi.mocked(authApi.updateInterfaceLocale)
  let savedSession: string | null
  let savedLocale: string | null
  let lang: string
  let dir: string
  beforeEach(() => {
    savedSession = sessionStorage.getItem(key)
    savedLocale = localStorage.getItem('streamix.interfaceLocale')
    sessionStorage.removeItem(key)
    lang = document.documentElement.lang
    dir = document.documentElement.dir
    vi.useFakeTimers()
    vi.setSystemTime(now)
    vi.mocked(authApi.me).mockReset()
    vi.mocked(authApi.refresh).mockReset()
    vi.mocked(authApi.logout).mockReset()
    save.mockReset()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
    if (savedSession === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, savedSession)
    if (savedLocale === null) localStorage.removeItem('streamix.interfaceLocale')
    else localStorage.setItem('streamix.interfaceLocale', savedLocale)
    document.documentElement.lang = lang
    document.documentElement.dir = dir
  })

  it.each(['/login', '/register'])('en %s cambia idioma local sin PATCH', async (path) => {
    await setup(path, 'ROLE_USER', false)
    await select('en')
    expect(document.documentElement.lang).toBe('en')
    expect(save).not.toHaveBeenCalled()
  })

  it.each(['ROLE_USER', 'ROLE_ADMIN'])('actualiza inmediatamente para %s y bloquea selector mientras guarda', async (role) => {
    const pending = deferred<AuthUser>()
    save.mockReturnValue(pending.promise)
    await setup('/', role)
    await select('en')
    expect(document.documentElement.lang).toBe('en')
    expect(screen.getByRole('combobox', { name: /^(Idioma|Language)$/ })).toBeDisabled()
    expect(screen.getByText(resources.en.auth.savingInterfaceLocale)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled()
    expect(save.mock.calls[0]).toEqual(['en', expect.objectContaining({ token: 'old-token', locale: 'en' })])
    // Do not import audio/subtitle or role changes from this response.
    await act(async () => pending.resolve({ ...changedUser(), roles: ['ROLE_SUPER_USER'], preferences: {
      ...changedUser().preferences, preferredAudioLocale: null, preferredSubtitleLocale: null, subtitlesEnabled: false,
    } }))
    const user = JSON.parse(screen.getByLabelText('test-user').textContent!) as AuthUser
    expect(user.roles).toEqual([role])
    expect(user.preferences).toEqual({ ...account.preferences, interfaceLocale: 'en' })
    expect(screen.getByRole('combobox', { name: /^(Idioma|Language)$/ })).toBeEnabled()
    expect(localStorage.getItem('streamix.interfaceLocale')).toBe('en')
  })

  it('conserva idioma ante fallo y permite reintentar', async () => {
    save.mockRejectedValueOnce(new ApiError({ kind: 'network', status: 0, code: 'NETWORK_ERROR', message: 'Offline' }))
      .mockResolvedValueOnce(changedUser())
    await setup()
    await select('en')
    expect(screen.getByText(resources.en.auth.interfaceLocaleSaveFailed)).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    expect(JSON.parse(screen.getByLabelText('test-user').textContent!).preferences.interfaceLocale).toBe('es')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: resources.en.auth.retryInterfaceLocale })))
    expect(save).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(resources.en.auth.interfaceLocaleSaveFailed)).not.toBeInTheDocument()
    expect(JSON.parse(screen.getByLabelText('test-user').textContent!).preferences.interfaceLocale).toBe('en')
  })

  it('traduce un error ya visible sin reemplazar su clave', async () => {
    save.mockRejectedValue(new Error('Failed'))
    await setup()
    await select('en')
    expect(screen.getByText(resources.en.auth.interfaceLocaleSaveFailed)).toBeInTheDocument()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Idioma local de prueba' })))
    expect(screen.getByText(resources.es.auth.interfaceLocaleSaveFailed)).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('timeout desbloquea selector y ofrece reintento', async () => {
    save.mockImplementation((_locale, { signal }) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')), { once: true })
    }))
    await setup()
    await select('en')
    await advance(10_000)
    expect(screen.getByRole('combobox', { name: /^(Idioma|Language)$/ })).toBeEnabled()
    expect(screen.getByText(resources.en.auth.interfaceLocaleSaveFailed)).toBeInTheDocument()
  })

  it('logout aborta el PATCH y descarta una respuesta tardía', async () => {
    const pending = deferred<AuthUser>()
    save.mockReturnValue(pending.promise)
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
    await setup()
    await select('en')
    const signal = save.mock.calls[0][1].signal
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign out' })))
    expect(signal?.aborted).toBe(true)
    await act(async () => pending.resolve(changedUser()))
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByLabelText('test-user')).toHaveTextContent('null')
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('PATCH 401 del token vigente cierra sesión', async () => {
    save.mockRejectedValue(unauthorized())
    await setup()
    await select('en')
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it.each([true, false])('preserva token renovado si el PATCH anterior termina con éxito=%s', async (success) => {
    const pending = deferred<AuthUser>()
    save.mockReturnValue(pending.promise)
    vi.mocked(authApi.refresh).mockImplementation(async () => ({ token: 'new-token', expires_in: 3600,
      session: { id: 42, expiresAt: new Date(Date.now() + 3600_000).toISOString() } }))
    await setup()
    await advance(3535_000)
    await select('en')
    await advance(5000)
    expect(screen.getByLabelText('test-token')).toHaveTextContent('new-token')
    await act(async () => { if (success) pending.resolve(changedUser()); else pending.reject(unauthorized()) })
    expect(screen.getByLabelText('test-token')).toHaveTextContent('new-token')
    expect(screen.getByText(account.email)).toBeInTheDocument()
    if (!success) expect(screen.getByText(resources.en.auth.interfaceLocaleSaveFailed)).toBeInTheDocument()
  })

  it('rechaza una respuesta de otra cuenta sin modificar usuario', async () => {
    save.mockResolvedValue({ ...changedUser(), id: 999 })
    await setup()
    await select('en')
    expect(screen.getByText(resources.en.auth.interfaceLocaleSaveFailed)).toBeInTheDocument()
    expect(JSON.parse(screen.getByLabelText('test-user').textContent!).id).toBe(42)
  })
})
