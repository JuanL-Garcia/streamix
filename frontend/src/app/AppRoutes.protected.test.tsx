import { StrictMode } from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../i18n/I18nProvider'
import { resources } from '../i18n/resources'
import { ApiError } from '../shared/api/ApiError'
import { authApi } from '../features/auth/api/authApi'
import AuthProvider from '../features/auth/context/AuthProvider'
import { useAuth } from '../features/auth/hooks/useAuth'
import type { AuthUser } from '../features/auth/types/auth.types'
import AppRoutes from './AppRoutes'

vi.mock('../features/auth/api/authApi', () => ({
  authApi: { me: vi.fn(), login: vi.fn(), logout: vi.fn(), refresh: vi.fn(), updateInterfaceLocale: vi.fn() },
}))

const storageKey = 'streamix.authSession'
const account: AuthUser = {
  id: 42, email: 'route@example.test', roles: ['ROLE_USER'],
  preferences: {
    interfaceLocale: 'es', preferredAudioLocale: 'ja',
    preferredSubtitleLocale: 'en', subtitlesEnabled: true,
  },
  createdAt: null,
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function storeSession(expiresAt = Date.now() + 3600_000) {
  sessionStorage.setItem(storageKey, JSON.stringify({
    version: 1, token: 'route-test-token', expiresAt,
  }))
}

function LocationProbe() {
  const location = useLocation()
  const { logout } = useAuth()
  return <><span aria-label="Ruta de prueba">{location.pathname}</span><button onClick={() => void logout()}>Logout de prueba</button></>
}

function renderRoute(path: string) {
  return render(
    <StrictMode>
      <I18nProvider initialLocale="es">
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider><AppRoutes /><LocationProbe /></AuthProvider>
        </MemoryRouter>
      </I18nProvider>
    </StrictMode>,
  )
}

function expectNoPrivateContent() {
  expect(screen.queryByRole('heading', { name: resources.es.common.homeTitle })).not.toBeInTheDocument()
  expect(screen.queryByText(account.email)).not.toBeInTheDocument()
}

describe('AppRoutes: rutas protegidas con AuthProvider real', () => {
  const meMock = vi.mocked(authApi.me)
  const loginMock = vi.mocked(authApi.login)
  let savedSession: string | null
  let savedLocale: string | null
  let savedTitle: string
  let savedLang: string
  let savedDir: string

  beforeEach(() => {
    savedSession = sessionStorage.getItem(storageKey)
    savedLocale = localStorage.getItem('streamix.interfaceLocale')
    savedTitle = document.title
    savedLang = document.documentElement.lang
    savedDir = document.documentElement.dir
    sessionStorage.removeItem(storageKey)
    meMock.mockReset()
    vi.mocked(authApi.refresh).mockReset()
    loginMock.mockReset()
    vi.mocked(authApi.logout).mockReset()
  })

  afterEach(() => {
    cleanup()
    if (savedSession === null) sessionStorage.removeItem(storageKey)
    else sessionStorage.setItem(storageKey, savedSession)
    if (savedLocale === null) localStorage.removeItem('streamix.interfaceLocale')
    else localStorage.setItem('streamix.interfaceLocale', savedLocale)
    document.title = savedTitle
    document.documentElement.lang = savedLang
    document.documentElement.dir = savedDir
    vi.restoreAllMocks()
  })

  it('redirige / a login sin sesión y no solicita /me', async () => {
    renderRoute('/')
    expectNoPrivateContent()
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/login$/)
    expect(meMock).not.toHaveBeenCalled()
  })

  it.each(['/', '/login', '/register'])('espera /me en %s sin mostrar formularios ni datos privados', async (path) => {
    storeSession()
    const pending = deferred<AuthUser>()
    meMock.mockReturnValue(pending.promise)
    renderRoute(path)
    await waitFor(() => expect(meMock).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('heading', { name: resources.es.auth.checkingSession })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Inicia sesión' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Crea tu cuenta' })).not.toBeInTheDocument()
    expectNoPrivateContent()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(new RegExp(`^${path}$`))
    await act(async () => { pending.resolve(account) })
    expect(await screen.findByRole('heading', { name: resources.es.common.homeTitle })).toBeInTheDocument()
    expect(screen.getByText(account.email)).toBeInTheDocument()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/$/)
    expect(meMock.mock.calls[0][0]).toMatchObject({ token: 'route-test-token' })
  })

  it('descarta una sesión vencida antes de acceder al contenido privado', async () => {
    storeSession(Date.now() - 1000)
    renderRoute('/')
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expectNoPrivateContent()
    expect(sessionStorage.getItem(storageKey)).toBeNull()
    expect(meMock).not.toHaveBeenCalled()
  })

  it('limpia un token rechazado por /me y redirige a login', async () => {
    storeSession()
    meMock.mockRejectedValue(new ApiError({ kind: 'http', status: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' }))
    renderRoute('/')
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expectNoPrivateContent()
    expect(sessionStorage.getItem(storageKey)).toBeNull()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/login$/)
  })

  it('conserva la ruta y el token ante fallo de red, y permite reintentar', async () => {
    const user = userEvent.setup()
    storeSession()
    meMock.mockRejectedValueOnce(new ApiError({ kind: 'network', status: 0, code: 'NETWORK_ERROR', message: 'Offline' }))
      .mockResolvedValueOnce(account)
    renderRoute('/')
    expect(await screen.findByText(resources.es.auth.networkError)).toBeInTheDocument()
    expectNoPrivateContent()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/$/)
    expect(sessionStorage.getItem(storageKey)).not.toBeNull()
    await user.click(screen.getByRole('button', { name: resources.es.auth.retrySession }))
    expect(await screen.findByRole('heading', { name: resources.es.common.homeTitle })).toBeInTheDocument()
    expect(meMock).toHaveBeenCalledTimes(2)
    expect(loginMock).not.toHaveBeenCalled()
  })

  it('redirige a inicio después del login solo cuando /me confirma la cuenta', async () => {
    const user = userEvent.setup()
    const pending = deferred<AuthUser>()
    loginMock.mockResolvedValue({
      token: 'new-route-token', expires_in: 3600,
      session: { id: 42, expiresAt: new Date(Date.now() + 3600_000).toISOString() },
    })
    meMock.mockReturnValue(pending.promise)
    renderRoute('/login')
    await user.type(await screen.findByLabelText('Correo electrónico'), account.email)
    await user.type(screen.getByLabelText('Contraseña', { exact: true }), 'DemoPassword123!')
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    await waitFor(() => expect(meMock).toHaveBeenCalledTimes(1))
    expectNoPrivateContent()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/login$/)
    await act(async () => { pending.resolve(account) })
    expect(await screen.findByRole('heading', { name: resources.es.common.homeTitle })).toBeInTheDocument()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/$/)
    expect(loginMock).toHaveBeenCalledTimes(1)
  })

  it('restaura la sesión al volver a montar la aplicación en /', async () => {
    storeSession()
    meMock.mockResolvedValue(account)
    const view = renderRoute('/')
    expect(await screen.findByText(account.email)).toBeInTheDocument()
    view.unmount()
    renderRoute('/')
    expect(await screen.findByText(account.email)).toBeInTheDocument()
    expect(meMock).toHaveBeenCalledTimes(2)
  })

  it('mantiene pública la verificación aun con /me pendiente', async () => {
    storeSession()
    const pending = deferred<AuthUser>()
    meMock.mockReturnValue(pending.promise)
    renderRoute('/verify-email?result=success&locale=es')
    expect(screen.getByRole('heading', { name: '¡Tu correo está verificado!' })).toBeInTheDocument()
    await act(async () => { pending.resolve(account) })
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/verify-email$/)
    expect(screen.getByRole('heading', { name: '¡Tu correo está verificado!' })).toBeInTheDocument()
  })

  it.each([
    ['ROLE_ADMIN', '/login'],
    ['ROLE_SUPER_USER', '/register'],
    ['ROLE_ADMIN', '/'],
    ['ROLE_SUPER_USER', '/admin'],
  ])('restaura %s desde %s hacia administración', async (role, path) => {
    storeSession()
    meMock.mockResolvedValue({ ...account, roles: ['ROLE_USER', role] })
    renderRoute(path)
    expect(await screen.findByRole('heading', { name: resources.es.admin.welcome })).toBeInTheDocument()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/admin$/)
    expect(screen.queryByRole('heading', { name: resources.es.common.homeTitle })).not.toBeInTheDocument()
  })

  it('impide que ROLE_USER abra administración directamente', async () => {
    storeSession()
    meMock.mockResolvedValue(account)
    renderRoute('/admin')
    expect(await screen.findByRole('heading', { name: resources.es.common.homeTitle })).toBeInTheDocument()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/$/)
    expect(screen.queryByRole('heading', { name: resources.es.admin.welcome })).not.toBeInTheDocument()
  })

  it.each(['ROLE_ADMIN', 'ROLE_SUPER_USER'])('login de %s abre su inicio administrativo', async (role) => {
    const user = userEvent.setup()
    loginMock.mockResolvedValue({ token: 'admin-token', expires_in: 3600,
      session: { id: 42, expiresAt: new Date(Date.now() + 3600_000).toISOString() } })
    meMock.mockResolvedValue({ ...account, roles: ['ROLE_USER', role] })
    renderRoute('/login')
    await user.type(await screen.findByLabelText('Correo electrónico'), account.email)
    await user.type(screen.getByLabelText('Contraseña', { exact: true }), 'DemoPassword123!')
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    expect(await screen.findByRole('heading', { name: resources.es.admin.welcome })).toBeInTheDocument()
    expect(screen.getByLabelText('Ruta de prueba')).toHaveTextContent(/^\/admin$/)
  })

  it.each(['ROLE_USER', 'ROLE_ADMIN'])('logout de %s revoca el token, limpia almacenamiento y vuelve a login', async (role) => {
    const user = userEvent.setup()
    storeSession()
    meMock.mockResolvedValue({ ...account, roles: [role] })
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
    renderRoute(role === 'ROLE_USER' ? '/' : '/admin')
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(sessionStorage.getItem(storageKey)).toBeNull()
    expect(authApi.logout).toHaveBeenCalledTimes(1)
    expect(vi.mocked(authApi.logout).mock.calls[0][0]).toMatchObject({ token: 'route-test-token' })
    expectNoPrivateContent()
  })

  it('limpia localmente y avisa si falla la revocación remota', async () => {
    const user = userEvent.setup()
    storeSession()
    meMock.mockResolvedValue(account)
    vi.mocked(authApi.logout).mockRejectedValue(new ApiError({ kind: 'network', status: 0, code: 'NETWORK_ERROR', message: 'Offline' }))
    renderRoute('/')
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByText(resources.es.auth.logoutLocalOnly)).toBeInTheDocument()
    expect(sessionStorage.getItem(storageKey)).toBeNull()
    expectNoPrivateContent()
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled()
  })

  it('acepta logout 401 como sesión ya terminada', async () => {
    const user = userEvent.setup()
    storeSession()
    meMock.mockResolvedValue(account)
    vi.mocked(authApi.logout).mockRejectedValue(new ApiError({ kind: 'http', status: 401, code: 'UNAUTHORIZED', message: 'Ended' }))
    renderRoute('/')
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled())
    expect(screen.queryByText(resources.es.auth.logoutLocalOnly)).not.toBeInTheDocument()
    expect(sessionStorage.getItem(storageKey)).toBeNull()
  })

  it('descarta /me tardío después de logout y bloquea login durante la revocación', async () => {
    const user = userEvent.setup()
    storeSession()
    const pendingMe = deferred<AuthUser>()
    const pendingLogout = deferred<void>()
    meMock.mockReturnValue(pendingMe.promise)
    vi.mocked(authApi.logout).mockReturnValue(pendingLogout.promise)
    renderRoute('/')
    await waitFor(() => expect(meMock).toHaveBeenCalledTimes(1))
    const signal = meMock.mock.calls[0][0].signal
    await user.click(screen.getByRole('button', { name: 'Logout de prueba' }))
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Logout de prueba' }))
    expect(authApi.logout).toHaveBeenCalledTimes(1)
    expect(signal?.aborted).toBe(true)
    await act(async () => { pendingMe.resolve(account) })
    expectNoPrivateContent()
    expect(sessionStorage.getItem(storageKey)).toBeNull()
    await act(async () => { pendingLogout.resolve() })
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled()
  })
})
