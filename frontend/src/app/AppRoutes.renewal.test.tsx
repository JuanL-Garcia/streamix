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
import type { AuthUser, SessionResponse } from '../features/auth/types/auth.types'
import AppRoutes from './AppRoutes'

vi.mock('../features/auth/api/authApi', () => ({ authApi: { me: vi.fn(), refresh: vi.fn(), updateInterfaceLocale: vi.fn(), logout: vi.fn() } }))
const key = 'streamix.authSession'
const now = Date.parse('2026-10-15T12:00:00Z')
const account: AuthUser = { id: 42, email: 'renew@example.test', roles: ['ROLE_USER'],
  preferences: { interfaceLocale: 'es', preferredAudioLocale: 'ja', preferredSubtitleLocale: 'en', subtitlesEnabled: true }, createdAt: null }
function response(): SessionResponse {
  return { token: 'new-token', expires_in: 3600,
    session: { id: 42, expiresAt: new Date(Date.now() + 3600_000).toISOString() } }
}
function Probe() {
  const { state } = useAuth()
  const location = useLocation()
  return <><span aria-label="test-token">{state.session?.token}</span><span aria-label="test-path">{location.pathname}</span></>
}
async function setup(role = 'ROLE_USER', ttl = 3600_000) {
  sessionStorage.setItem(key, JSON.stringify({ version: 1, token: 'old-token', expiresAt: now + ttl }))
  vi.mocked(authApi.me).mockResolvedValue({ ...account, roles: [role] })
  await act(async () => {
    render(<StrictMode><I18nProvider initialLocale="es"><MemoryRouter initialEntries={['/']}>
      <AuthProvider><AppRoutes /><Probe /></AuthProvider>
    </MemoryRouter></I18nProvider></StrictMode>)
  })
}
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('Renovación integrada con rutas y logout', () => {
  let savedSession: string | null
  let savedLocale: string | null
  let lang: string
  let dir: string
  beforeEach(() => {
    savedSession = sessionStorage.getItem(key)
    savedLocale = localStorage.getItem('streamix.interfaceLocale')
    lang = document.documentElement.lang
    dir = document.documentElement.dir
    vi.useFakeTimers()
    vi.setSystemTime(now)
    // Las consultas de catálogo y dashboard quedan fuera de esta prueba de sesión.
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Offline'))
    vi.mocked(authApi.me).mockReset()
    vi.mocked(authApi.refresh).mockReset()
    vi.mocked(authApi.logout).mockReset()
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

  it.each(['ROLE_USER', 'ROLE_ADMIN', 'ROLE_SUPER_USER'])('renueva %s conservando usuario y destino', async (role) => {
    vi.mocked(authApi.refresh).mockImplementation(async () => response())
    await setup(role)
    const path = role === 'ROLE_USER' ? '/' : '/admin'
    await advance(3540_000)
    expect(screen.getByLabelText('test-token')).toHaveTextContent('new-token')
    expect(screen.getByLabelText('test-path').textContent).toBe(path)
    expect(screen.getByText(account.email)).toBeInTheDocument()
    expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ token: 'new-token' })
    expect(authApi.me).toHaveBeenCalledTimes(1)
    await advance(3540_000)
    expect(authApi.refresh).toHaveBeenCalledTimes(2)
    expect(vi.mocked(authApi.refresh).mock.calls[1][0].token).toBe('new-token')
  })

  it('conserva la renovación en memoria cuando falla el almacenamiento', async () => {
    vi.mocked(authApi.refresh).mockImplementation(async () => response())
    await setup()
    const original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, name: string, value: string) {
      if (name === key) throw new Error('Blocked')
      original.call(this, name, value)
    })
    await advance(3540_000)
    expect(screen.getByLabelText('test-token')).toHaveTextContent('new-token')
    expect(screen.getByText(resources.es.auth.memorySession)).toBeInTheDocument()
    expect(screen.getByText(account.email)).toBeInTheDocument()
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' })))
    expect(vi.mocked(authApi.logout).mock.calls[0][0].token).toBe('new-token')
  })

  it('un 401 de renovación limpia sesión y abre login', async () => {
    vi.mocked(authApi.refresh).mockRejectedValue(new ApiError({ kind: 'http', status: 401, code: 'UNAUTHORIZED', message: 'Ended' }))
    await setup('ROLE_ADMIN')
    await advance(3540_000)
    expect(screen.getByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(screen.getByText(resources.es.auth.sessionExpired)).toBeInTheDocument()
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(screen.queryByText(account.email)).not.toBeInTheDocument()
  })

  it('vence mientras permanece abierta si no se puede renovar', async () => {
    vi.mocked(authApi.refresh).mockRejectedValue(new ApiError({ kind: 'network', status: 0, code: 'NETWORK_ERROR', message: 'Offline' }))
    await setup('ROLE_USER', 30_000)
    await advance(0)
    expect(screen.getByText(account.email)).toBeInTheDocument()
    await advance(30_000)
    expect(screen.getByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('logout aborta renovación y una respuesta tardía no restaura sesión', async () => {
    let resolve!: (value: SessionResponse) => void
    vi.mocked(authApi.refresh).mockReturnValue(new Promise((done) => { resolve = done }))
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
    await setup()
    await advance(3540_000)
    const signal = vi.mocked(authApi.refresh).mock.calls[0][0].signal
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' })))
    expect(signal?.aborted).toBe(true)
    await act(async () => { resolve(response()) })
    expect(screen.getByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(screen.getByLabelText('test-token')).toBeEmptyDOMElement()
    expect(vi.getTimerCount()).toBe(0)
  })
})
