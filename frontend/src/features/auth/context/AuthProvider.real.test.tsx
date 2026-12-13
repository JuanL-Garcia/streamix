// This opt-in test runs in Node; keep its environment type local to the file.
declare const process: { env: Record<string, string | undefined> }
import { StrictMode } from 'react'
import type { ReactNode } from 'react'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import { authApi } from '../api/authApi'
import { useAuth } from '../hooks/useAuth'
import AuthProvider from './AuthProvider'

// Explicit opt-in: ordinary unit runs never contact the backend.
// Supply credentials through environment variables; never commit them.
const env = process.env
const enabled = env.STREAMIX_REAL_API === '1'
const origin = env.STREAMIX_REAL_API_ORIGIN ?? 'http://localhost:5173'
const key = 'streamix.authSession'
function Wrapper({ children }: { children: ReactNode }) {
  return <StrictMode><I18nProvider initialLocale="es"><AuthProvider>{children}</AuthProvider></I18nProvider></StrictMode>
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe.skipIf(!enabled)('Integración explícita con Symfony real', () => {
  it('restaura, renueva automáticamente y termina la sesión por un 401 real', async () => {
    const email = env.STREAMIX_REAL_API_EMAIL
    const password = env.STREAMIX_REAL_API_PASSWORD
    if (!email || !password) throw new Error('Real API test requires credentials in environment variables.')
    const savedSession = sessionStorage.getItem(key)
    const savedLocale = localStorage.getItem('streamix.interfaceLocale')
    const savedLang = document.documentElement.lang
    const savedDir = document.documentElement.dir
    const transport = globalThis.fetch.bind(globalThis)
    // Route real HTTP from jsdom's origin through the running Vite proxy.
    // Neither requests nor responses are mocked.
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      return transport(new URL(url.pathname + url.search, origin), init)
    })
    let token: string | null = null
    let revoked = false
    try {
      const login = await authApi.login({ email, password }, { locale: 'es' })
      token = login.token
      const account = await authApi.me({ token, locale: 'es' })
      // JWTs issued in the same second can be identical.
      await new Promise((resolve) => setTimeout(resolve, 1100))
      // Shorten only this test's local candidate lifetime to enter the
      // renewal window. Symfony clock, token and expiration stay unchanged.
      sessionStorage.setItem(key, JSON.stringify({ version: 1, token, expiresAt: Date.now() + 59_000 }))
      const view = renderHook(() => useAuth(), { wrapper: Wrapper })
      await waitFor(() => {
        expect(view.result.current.state.status).toBe('authenticated')
        expect(view.result.current.state.session?.token === login.token).toBe(false)
      }, { timeout: 15_000 })
      const state = view.result.current.state
      if (state.status !== 'authenticated') throw new Error('Expected authenticated state after renewal.')
      token = state.session.token
      expect(state.user.id).toBe(account.id)
      expect(state.user.roles).toEqual(account.roles)
      expect(state.session.expiresAt).toBeGreaterThan(Date.now() + 60_000)
      expect(JSON.parse(sessionStorage.getItem(key)!).token === token).toBe(true)
      const result = await view.result.current.privateRequest<{ id: number }>('/api/me')
      expect(result.status).toBe(200)
      expect(result.data?.id).toBe(account.id)
      // Revoke outside React, as when the server ends a session remotely.
      await authApi.logout({ token, locale: 'es' })
      revoked = true
      let rejectedStatus: number | undefined
      await act(async () => {
        await view.result.current.privateRequest('/api/me').catch((error: { status?: number }) => { rejectedStatus = error.status })
      })
      expect(rejectedStatus).toBe(401)
      expect(view.result.current.state.status).toBe('anonymous')
      expect(sessionStorage.getItem(key)).toBeNull()
    } finally {
      cleanup()
      if (token && !revoked) await authApi.logout({ token, locale: 'es' }).catch(() => undefined)
      if (savedSession === null) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, savedSession)
      if (savedLocale === null) localStorage.removeItem('streamix.interfaceLocale')
      else localStorage.setItem('streamix.interfaceLocale', savedLocale)
      document.documentElement.lang = savedLang
      document.documentElement.dir = savedDir
    }
  }, 30_000)
})
