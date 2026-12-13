import { StrictMode } from 'react'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../shared/api/ApiError'
import { authApi } from '../api/authApi'
import type { StoredSession } from '../types/session.types'
import type { InterfaceLocale } from '../../../i18n/locales'
import type { SessionResponse } from '../types/auth.types'
import { useSessionRenewal } from './useSessionRenewal'

vi.mock('../api/authApi', () => ({ authApi: { refresh: vi.fn() } }))
const start = Date.parse('2026-10-15T12:00:00Z')
function response(): SessionResponse {
  return { token: 'renewed', expires_in: 3600,
    session: { id: 1, expiresAt: new Date(Date.now() + 3600_000).toISOString() } }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
function setup(ttl = 3600_000) {
  const session: StoredSession = { version: 1, token: 'original', expiresAt: start + ttl }
  const onRenewed = vi.fn()
  const onExpired = vi.fn()
  const view = renderHook(({ current, locale }: { current: StoredSession | null; locale: InterfaceLocale }) =>
    useSessionRenewal({ session: current, locale, onRenewed, onExpired }),
  { initialProps: { current: session as StoredSession | null, locale: 'es' as InterfaceLocale }, wrapper: StrictMode })
  return { ...view, session, onRenewed, onExpired }
}

describe('useSessionRenewal', () => {
  const refresh = vi.mocked(authApi.refresh)
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(start); refresh.mockReset() })
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

  it('renueva exactamente al entrar en el margen con el token vigente', async () => {
    refresh.mockImplementation(async () => response())
    const { session, onRenewed } = setup()
    await advance(3539_999)
    expect(refresh).not.toHaveBeenCalled()
    await advance(1)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh.mock.calls[0][0]).toMatchObject({ token: 'original', locale: 'es' })
    expect(onRenewed).toHaveBeenCalledWith(session, expect.objectContaining({ token: 'renewed', expiresAt: start + 3540_000 + 3600_000 }))
  })

  it('no duplica solicitudes por foco, conexión y visibilidad', async () => {
    const pending = deferred<SessionResponse>()
    refresh.mockReturnValue(pending.promise)
    setup()
    await advance(3540_000)
    act(() => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('online'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it.each([401, 403])('expira ante HTTP %s', async (status) => {
    refresh.mockRejectedValue(new ApiError({ kind: 'http', status, code: 'DENIED', message: 'Denied' }))
    const { session, onExpired, onRenewed } = setup()
    await advance(3540_000)
    expect(onExpired).toHaveBeenCalledExactlyOnceWith(session)
    expect(onRenewed).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reintenta un fallo de red sin expirar anticipadamente', async () => {
    refresh.mockRejectedValueOnce(new ApiError({ kind: 'network', status: 0, code: 'NETWORK_ERROR', message: 'Offline' }))
      .mockImplementationOnce(async () => response())
    const { onExpired, onRenewed } = setup()
    await advance(3540_000)
    expect(onExpired).not.toHaveBeenCalled()
    await advance(14_999)
    expect(refresh).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(onRenewed).toHaveBeenCalledTimes(1)
  })

  it('respeta Retry-After aunque vuelva el foco', async () => {
    refresh.mockRejectedValueOnce(new ApiError({ kind: 'http', status: 429, code: 'RATE_LIMITED', message: 'Wait', retryAfterSeconds: 30 }))
      .mockImplementationOnce(async () => response())
    setup()
    await advance(3540_000)
    await advance(15_000)
    act(() => window.dispatchEvent(new Event('focus')))
    expect(refresh).toHaveBeenCalledTimes(1)
    await advance(15_000)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('aborta por timeout y reintenta con espera', async () => {
    refresh.mockImplementationOnce(({ signal }) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')), { once: true })
    })).mockImplementationOnce(async () => response())
    setup()
    await advance(3540_000)
    const signal = refresh.mock.calls[0][0].signal
    await advance(10_000)
    expect(signal?.aborted).toBe(true)
    await advance(14_999)
    expect(refresh).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('vence aun si la renovación no responde y descarta su respuesta tardía', async () => {
    const pending = deferred<SessionResponse>()
    refresh.mockReturnValue(pending.promise)
    const { session, onExpired, onRenewed } = setup(5000)
    await advance(0)
    const signal = refresh.mock.calls[0][0].signal
    await advance(5000)
    expect(signal?.aborted).toBe(true)
    expect(onExpired).toHaveBeenCalledExactlyOnceWith(session)
    await act(async () => { pending.resolve(response()) })
    expect(onRenewed).not.toHaveBeenCalled()
  })

  it('comprueba vencimiento al volver de una pestaña suspendida', async () => {
    const { session, onExpired } = setup()
    vi.setSystemTime(start + 3600_001)
    act(() => window.dispatchEvent(new Event('focus')))
    expect(onExpired).toHaveBeenCalledExactlyOnceWith(session)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('cambiar idioma no aborta la solicitud activa', async () => {
    refresh.mockReturnValue(deferred<SessionResponse>().promise)
    const { rerender, session } = setup()
    await advance(3540_000)
    const signal = refresh.mock.calls[0][0].signal
    rerender({ current: session, locale: 'en' })
    expect(signal?.aborted).toBe(false)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('limpia solicitudes y todos los temporizadores al desmontar', async () => {
    const pending = deferred<SessionResponse>()
    refresh.mockReturnValue(pending.promise)
    const { unmount, onRenewed } = setup()
    await advance(3540_000)
    const signal = refresh.mock.calls[0][0].signal
    unmount()
    expect(signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => { pending.resolve(response()) })
    expect(onRenewed).not.toHaveBeenCalled()
  })

  it('programa el siguiente ciclo con el token renovado', async () => {
    refresh.mockImplementation(async () => response())
    const { onRenewed, rerender } = setup()
    await advance(3540_000)
    const renewed = onRenewed.mock.calls[0][1] as StoredSession
    rerender({ current: renewed, locale: 'es' })
    await advance(3540_000)
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh.mock.calls[1][0].token).toBe('renewed')
  })
})
