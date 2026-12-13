import { StrictMode } from 'react'
import type { ReactNode } from 'react'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import { useI18n } from '../../../i18n/useI18n'
import { ApiError } from '../../../shared/api/ApiError'
import { authApi } from '../api/authApi'
import { useAuth } from '../hooks/useAuth'
import type { AuthUser } from '../types/auth.types'
import AuthProvider from './AuthProvider'

vi.mock('../api/authApi', () => ({ authApi: { me: vi.fn(), refresh: vi.fn(), logout: vi.fn() } }))
const key = 'streamix.authSession'
const start = Date.parse('2026-10-15T12:00:00Z')
const user: AuthUser = { id: 42, email: 'private@example.test', roles: ['ROLE_USER'],
  preferences: { interfaceLocale: 'es', preferredAudioLocale: 'ja', preferredSubtitleLocale: 'en', subtitlesEnabled: true }, createdAt: null }
function response(status = 200) {
  return new Response(JSON.stringify(status === 200 ? { value: 42 } : { code: 'ERROR' }), {
    status, headers: { 'Content-Type': 'application/json' },
  })
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
function Wrapper({ children }: { children: ReactNode }) {
  return <StrictMode><I18nProvider initialLocale="es"><AuthProvider>{children}</AuthProvider></I18nProvider></StrictMode>
}
async function setup(authenticated = true) {
  if (authenticated) sessionStorage.setItem(key, JSON.stringify({ version: 1, token: 'original', expiresAt: start + 3600_000 }))
  vi.mocked(authApi.me).mockResolvedValue(user)
  const view = renderHook(() => ({ ...useAuth(), ...useI18n() }), { wrapper: Wrapper })
  await act(async () => { await Promise.resolve() })
  return view
}
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('AuthProvider: privateRequest', () => {
  const fetchMock = vi.fn<typeof fetch>()
  let savedSession: string | null
  let savedLocale: string | null
  let lang: string
  let dir: string
  beforeEach(() => {
    savedSession = sessionStorage.getItem(key)
    savedLocale = localStorage.getItem('streamix.interfaceLocale')
    lang = document.documentElement.lang
    dir = document.documentElement.dir
    sessionStorage.removeItem(key)
    vi.useFakeTimers()
    vi.setSystemTime(start)
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    vi.mocked(authApi.me).mockReset()
    vi.mocked(authApi.refresh).mockReset()
    vi.mocked(authApi.logout).mockReset()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    if (savedSession === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, savedSession)
    if (savedLocale === null) localStorage.removeItem('streamix.interfaceLocale')
    else localStorage.setItem('streamix.interfaceLocale', savedLocale)
    document.documentElement.lang = lang
    document.documentElement.dir = dir
  })

  it('envía Bearer, idioma vigente y devuelve datos tipados', async () => {
    const { result } = await setup()
    fetchMock.mockResolvedValue(response())
    act(() => result.current.setLocale('en'))
    const received = await result.current.privateRequest<{ value: number }>('/api/me')
    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers)
    expect(headers.get('Authorization')).toBe('Bearer original')
    expect(headers.get('Accept-Language')).toBe('en')
    expect(received.data?.value).toBe(42)
  })

  it('rechaza sin sesión sin ejecutar fetch', async () => {
    const { result } = await setup(false)
    await expect(result.current.privateRequest('/api/me')).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('401 vigente invalida sesión y conserva el error HTTP para el consumidor', async () => {
    const { result } = await setup()
    fetchMock.mockResolvedValue(response(401))
    let error: unknown
    await act(async () => { error = await result.current.privateRequest('/api/me').catch((caught: unknown) => caught) })
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 401 })
    expect(result.current.state).toMatchObject({ status: 'anonymous', errorKey: 'auth.sessionExpired' })
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('401 cancela otras solicitudes y descarta sus respuestas tardías', async () => {
    const { result } = await setup()
    const pending = deferred<Response>()
    fetchMock.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response(401))
    const first = result.current.privateRequest('/api/me').catch((error: unknown) => error)
    const signal = fetchMock.mock.calls[0][1]?.signal
    await act(async () => { await result.current.privateRequest('/api/me').catch(() => undefined) })
    expect(signal?.aborted).toBe(true)
    pending.resolve(response())
    expect(await first).toMatchObject({ name: 'AbortError' })
  })

  it('un 401 de token anterior no elimina la sesión renovada', async () => {
    const { result } = await setup()
    const pending = deferred<Response>()
    fetchMock.mockReturnValue(pending.promise)
    const first = result.current.privateRequest('/api/me').catch((error: unknown) => error)
    vi.mocked(authApi.refresh).mockImplementation(async () => ({ token: 'renewed', expires_in: 3600,
      session: { id: 42, expiresAt: new Date(Date.now() + 3600_000).toISOString() } }))
    await advance(3540_000)
    pending.resolve(response(401))
    expect(await first).toMatchObject({ status: 401 })
    expect(result.current.state).toMatchObject({ status: 'authenticated', session: { token: 'renewed' } })
    fetchMock.mockResolvedValue(response())
    await result.current.privateRequest('/api/me')
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('Authorization')).toBe('Bearer renewed')
  })

  it('403 conserva la sesión', async () => {
    const { result } = await setup()
    fetchMock.mockResolvedValue(response(403))
    await expect(result.current.privateRequest('/api/me')).rejects.toMatchObject({ status: 403 })
    expect(result.current.state.status).toBe('authenticated')
  })

  it('fallo de red conserva la sesión', async () => {
    const { result } = await setup()
    fetchMock.mockRejectedValue(new TypeError('Offline'))
    await expect(result.current.privateRequest('/api/me')).rejects.toMatchObject({ kind: 'network' })
    expect(result.current.state.status).toBe('authenticated')
  })

  it('logout cancela llamadas y descarta respuestas pendientes', async () => {
    const { result } = await setup()
    const pending = deferred<Response>()
    fetchMock.mockReturnValue(pending.promise)
    const request = result.current.privateRequest('/api/me').catch((error: unknown) => error)
    const signal = fetchMock.mock.calls[0][1]?.signal
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
    await act(async () => { await result.current.logout() })
    expect(signal?.aborted).toBe(true)
    pending.resolve(response())
    expect(await request).toMatchObject({ name: 'AbortError' })
    expect(result.current.state.status).toBe('anonymous')
  })

  it('conserva el motivo de cancelación del consumidor sin afectar otras llamadas', async () => {
    const { result } = await setup()
    const pending = deferred<Response>()
    fetchMock.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response())
    const controller = new AbortController()
    const reason = new DOMException('Caller cancelled', 'AbortError')
    const request = result.current.privateRequest('/api/me', { signal: controller.signal }).catch((error: unknown) => error)
    controller.abort(reason)
    pending.resolve(response())
    expect(await request).toBe(reason)
    expect((await result.current.privateRequest('/api/me')).status).toBe(200)
    expect(result.current.state.status).toBe('authenticated')
  })

  it('no envía si la señal ya estaba cancelada', async () => {
    const { result } = await setup()
    const controller = new AbortController()
    const reason = new DOMException('Already cancelled', 'AbortError')
    controller.abort(reason)
    await expect(result.current.privateRequest('/api/me', { signal: controller.signal })).rejects.toBe(reason)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('desmontar cancela las llamadas privadas', async () => {
    const { result, unmount } = await setup()
    const pending = deferred<Response>()
    fetchMock.mockReturnValue(pending.promise)
    const request = result.current.privateRequest('/api/me').catch((error: unknown) => error)
    const signal = fetchMock.mock.calls[0][1]?.signal
    unmount()
    expect(signal?.aborted).toBe(true)
    pending.resolve(response())
    expect(await request).toMatchObject({ name: 'AbortError' })
  })

  it.each(['POST', 'PATCH'] as const)('no reintenta una mutación %s', async (method) => {
    const { result } = await setup()
    fetchMock.mockResolvedValue(response(500))
    await expect(result.current.privateRequest('/api/me/preferences', { method, body: { interfaceLocale: 'en' } })).rejects.toMatchObject({ status: 500 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('una función retenida de una sesión anterior no puede enviar solicitudes', async () => {
    const { result } = await setup()
    const previous = result.current.privateRequest
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
    await act(async () => { await result.current.logout() })
    sessionStorage.setItem(key, JSON.stringify({ version: 1, token: 'another-session', expiresAt: start + 3600_000 }))
    await act(async () => { await result.current.retrySession() })
    await expect(previous('/api/me')).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.current.state.status).toBe('authenticated')
  })

  it('recomprobar sesión cancela solicitudes de la generación anterior', async () => {
    const { result } = await setup()
    const pending = deferred<Response>()
    fetchMock.mockReturnValue(pending.promise)
    const request = result.current.privateRequest('/api/me').catch((error: unknown) => error)
    await act(async () => { await result.current.retrySession() })
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true)
    pending.resolve(response())
    expect(await request).toMatchObject({ name: 'AbortError' })
  })
})
