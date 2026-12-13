import ToastProvider from '../../../shared/notifications/ToastProvider'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import type { InterfaceLocale } from '../../../i18n/locales'
import { resources } from '../../../i18n/resources'
import { AuthContext } from '../../auth/context/AuthContext'
import type { AuthContextValue } from '../../auth/context/AuthContext'
import AdminHomePage from '../pages/AdminHomePage'

function auth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    state: {
      status: 'authenticated', errorKey: null,
      user: { id: 42, email: 'dashboard@example.test', roles: ['ROLE_ADMIN'],
        preferences: { interfaceLocale: 'es', preferredAudioLocale: null,
          preferredSubtitleLocale: null, subtitlesEnabled: false }, createdAt: null },
      session: { version: 1, token: 'unit-only', expiresAt: Date.now() + 3600_000 },
    },
    persistenceAvailable: true, pendingVerification: null,
    clearPendingVerification: vi.fn(), isLoggingOut: false, logout: vi.fn(async () => {}),
    isLoggingIn: false, login: vi.fn(async () => {}), retrySession: vi.fn(async () => {}),
    isSavingInterfaceLocale: false, interfaceLocaleErrorKey: null,
    saveInterfaceLocale: vi.fn(async () => {}), privateRequest: vi.fn().mockImplementation(async (path: string) => ({ status: 200, data: path === '/api/admin/dashboard'
      ? { data: { totals: { users: 0, titles: 0, seasons: 0, videos: 0 }, distribution: [0, 7, 13, 17, 18].map(ageRating => ({ ageRating, count: 0 })) } }
      : { data: [], pagination: { page: 1, limit: 20, total: 0, pages: 0 } } })), acceptPlaybackPreferences: vi.fn(), ...overrides,
  }
}

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="location">{location.pathname}{location.search}</span>
}

function mount(value = auth(), locale: InterfaceLocale = 'es') {
  return render(<I18nProvider initialLocale={locale}><MemoryRouter initialEntries={['/admin']}>
    <AuthContext.Provider value={value}><ToastProvider><AdminHomePage /><LocationProbe /></ToastProvider></AuthContext.Provider>
  </MemoryRouter></I18nProvider>)
}

async function openAccount() {
  const user = userEvent.setup()
  const summary = screen.getByText(resources.es.admin.account).closest('summary')!
  await user.click(summary)
  return { user, summary, details: summary.parentElement as HTMLDetailsElement }
}

describe('Dashboard administrativo: maquetación', () => {
  it.each(['es', 'en'] as const)('presenta cuatro métricas reales, incluyendo cero en %s', async locale => {
    mount(auth(), locale)
    const a = resources[locale].admin
    expect(screen.getByRole('heading', { level: 1, name: a.welcome })).toBeInTheDocument()
    await screen.findAllByText('0', { selector: 'p' })
    const main = screen.getByRole('main')
    for (const label of [a.totalUsers, a.totalTitles, a.totalSeasons, a.totalVideos]) {
      const card = within(main).getByRole('heading', { level: 2, name: label }).closest('section')!
      expect(within(card).getByText('0')).toBeInTheDocument()
      expect(within(card).queryByText('—')).not.toBeInTheDocument()
    }
    const metrics = within(main).getByRole('heading', { name: a.totalUsers }).closest('section')!.parentElement!
    expect(within(metrics).queryByText('—')).not.toBeInTheDocument()
    expect(within(main).queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it.each(['es', 'en'] as const)('muestra tareas/gráfica vacías y dos bloques Próximamente en %s', async locale => {
    mount(auth(), locale)
    const a = resources[locale].admin
    expect(await screen.findByText(a.processingEmpty)).toBeInTheDocument()
    expect(screen.getByText(a.distributionEmpty)).toBeInTheDocument()
    expect(screen.getByText(a.distributionDescription)).toBeInTheDocument()
    for (const title of [a.mostViewed, a.recentActivity]) {
      expect(within(screen.getByRole('region', { name: title }))
        .getByText(resources[locale].common.comingSoon)).toBeInTheDocument()
    }
  })

  it('habilita búsqueda y conserva secciones pendientes y salto al contenido', () => {
    mount()
    const search = screen.getByRole('searchbox', { name: resources.es.admin.seriesSearch })
    expect(search).toBeEnabled()
    expect(screen.queryByText(resources.es.admin.searchUnavailable)).not.toBeInTheDocument()
    expect(screen.getAllByRole('searchbox')).toHaveLength(1)
    expect(screen.getByRole('link', { name: resources.es.admin.series })).toHaveAttribute('href', '/admin/series')
    for (const label of [resources.es.admin.users, resources.es.admin.settings]) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}`) })).toBeDisabled()
    }
    expect(screen.getByRole('link', { name: resources.es.admin.dashboard })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: resources.es.common.skipToContent })).toHaveAttribute('href', '#admin-content')
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('button', { name: resources.es.admin.openNavigation })).toContainHTML('aria-hidden="true"')
  })

  it.each(['es', 'en'] as const)('busca desde dashboard con lupa y Enter en %s', async locale => {
    const user = userEvent.setup()
    mount(auth(), locale)
    const a = resources[locale].admin
    const search = screen.getByRole('searchbox', { name: a.seriesSearch })
    await user.type(search, '  acción & drama  ')
    await user.click(screen.getByRole('button', { name: a.searchSubmit }))
    const first = new URL(screen.getByTestId('location').textContent!, 'http://localhost')
    expect(first.pathname).toBe('/admin/series')
    expect(first.searchParams.get('search')).toBe('acción & drama')
    expect(first.searchParams.get('page')).toBe('1')
    await user.clear(search)
    await user.type(search, 'anime{Enter}')
    const second = new URL(screen.getByTestId('location').textContent!, 'http://localhost')
    expect(second.searchParams.get('search')).toBe('anime')
    await user.clear(search)
    await user.keyboard('{Enter}')
    const empty = new URL(screen.getByTestId('location').textContent!, 'http://localhost')
    expect(empty.pathname).toBe('/admin/series')
    expect(empty.searchParams.has('search')).toBe(false)
  })
  it('abre cuenta, conserva nombre accesible del selector y cierra con Escape devolviendo foco', async () => {
    mount()
    expect(document.querySelector('details')).not.toHaveAttribute('open')
    const { user, summary, details } = await openAccount()
    expect(details.open).toBe(true)
    expect(screen.getByRole('combobox', { name: resources.es.common.language })).toBeEnabled()
    expect(screen.getByRole('link', { name: resources.es.account.title })).toHaveAttribute('href', '/account')
    await user.tab()
    await user.keyboard('{Escape}')
    expect(details.open).toBe(false)
    expect(summary).toHaveFocus()
  })

  it('conserva el desplegable al moverse dentro y lo cierra al salir por teclado', async () => {
    mount()
    const { user, details } = await openAccount()
    await user.tab()
    expect(screen.getByRole('link', { name: resources.es.account.title })).toHaveFocus()
    await user.tab()
    const releaseLink = screen.getByRole('link', { name: resources.es.common.releaseNotes })
    expect(releaseLink).toHaveFocus()
    expect(releaseLink).toHaveAttribute('href', '/release-notes')
    await user.tab()
    expect(screen.getByRole('combobox')).toHaveFocus()
    expect(details.open).toBe(true)
    await user.tab()
    expect(details.open).toBe(false)
  })

  it('cambia textos y delega el guardado exclusivo del idioma a la sesión', async () => {
    const value = auth()
    mount(value)
    const { user } = await openAccount()
    await user.selectOptions(screen.getByRole('combobox'), 'en')
    expect(screen.getByRole('heading', { level: 1, name: resources.en.admin.welcome })).toBeInTheDocument()
    expect(value.saveInterfaceLocale).toHaveBeenCalledExactlyOnceWith('en')
    expect(value.privateRequest).toHaveBeenCalledWith(expect.stringContaining('/api/admin/processing?'), expect.anything())
  })

  it('bloquea selector mientras guarda y mantiene logout disponible', async () => {
    mount(auth({ isSavingInterfaceLocale: true }))
    await openAccount()
    expect(screen.getByRole('combobox')).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent(resources.es.auth.savingInterfaceLocale)
    expect(screen.getByRole('button', { name: resources.es.common.signOut })).toBeEnabled()
  })

  it('muestra el error de idioma y permite reintentar', async () => {
    const value = auth({ interfaceLocaleErrorKey: 'auth.interfaceLocaleSaveFailed' })
    mount(value)
    const { user } = await openAccount()
    expect(screen.getByRole('status')).toHaveTextContent(resources.es.auth.interfaceLocaleSaveFailed)
    await user.click(screen.getByRole('button', { name: resources.es.auth.retryInterfaceLocale }))
    expect(value.saveInterfaceLocale).toHaveBeenCalledExactlyOnceWith('es')
  })

  it('delega logout y deshabilita el botón durante el cierre', async () => {
    const value = auth()
    const { unmount } = mount(value)
    await userEvent.setup().click(screen.getByRole('button', { name: resources.es.common.signOut }))
    expect(value.logout).toHaveBeenCalledTimes(1)
    unmount()
    mount(auth({ isLoggingOut: true }))
    expect(screen.getByRole('button', { name: resources.es.common.signOut })).toBeDisabled()
  })

  it('conserva aviso de sesión en memoria y consulta datos administrativos', () => {
    const value = auth({ persistenceAvailable: false })
    mount(value)
    expect(within(screen.getByRole('main')).getByText(resources.es.auth.memorySession)).toHaveAttribute('role', 'status')
    expect(value.privateRequest).toHaveBeenCalledWith(expect.stringContaining('/api/admin/processing?'), expect.anything())
  })

  it.each(['anonymous', 'checking'] as const)('no presenta datos privados con estado %s', status => {
    mount(auth({ state: { status, user: null, session: null, errorKey: null } }))
    expect(screen.queryByRole('main')).not.toBeInTheDocument()
    expect(screen.queryByText('dashboard@example.test')).not.toBeInTheDocument()
  })
  it.each(['es', 'en'] as const)('muestra cantidades y distribución reales en %s', async locale => {
    const data = { totals: { users: 12482, titles: 4, seasons: 7, videos: 25 },
      distribution: [{ ageRating: 0, count: 1 }, { ageRating: 13, count: 3 }] }
    const request = vi.fn().mockImplementation(async (path: string) => ({
      status: 200, data: path === '/api/admin/dashboard' ? { data }
        : { data: [], pagination: { page: 1, limit: 20, total: 0, pages: 0 } },
    }))
    mount(auth({ privateRequest: request }), locale)
    const a = resources[locale].admin
    const card = screen.getByRole('heading', { name: a.totalVideos }).closest('section')!
    expect(await within(card).findByText('25')).toBeInTheDocument()
    const users = screen.getByRole('heading', { name: a.totalUsers }).closest('section')!
    expect(within(users).getByText(/12[.,]482/)).toBeInTheDocument()
    const region = screen.getByRole('region', { name: a.distribution })
    expect(within(region).getByRole('img', { name: a.ageDistributionChart })).toBeInTheDocument()
    expect(within(region).getByText(/75/)).toHaveTextContent('3')
    expect(within(region).getByText('PG-13')).toBeInTheDocument()
  })

  it('permite reintentar y conserva las últimas cifras ante un fallo de actualización', async () => {
    let fail = true
    const request = vi.fn().mockImplementation(async (path: string) => {
      if (path !== '/api/admin/dashboard') return { status: 200, data: { data: [],
        pagination: { page: 1, limit: 20, total: 0, pages: 0 } } }
      if (fail) throw new Error('Network')
      return { status: 200, data: { data: { totals: { users: 2, titles: 1, seasons: 1, videos: 25 },
        distribution: [{ ageRating: 13, count: 1 }] } } }
    })
    mount(auth({ privateRequest: request }))
    expect(await screen.findByRole('alert')).toHaveTextContent(resources.es.admin.statsLoadFailed)
    const card = screen.getByRole('heading', { name: resources.es.admin.totalVideos }).closest('section')!
    expect(within(card).queryByText('0')).not.toBeInTheDocument()
    fail = false
    await userEvent.setup().click(screen.getByRole('button', { name: resources.es.admin.refreshDashboard }))
    expect(await within(card).findByText('25')).toBeInTheDocument()
    fail = true
    await userEvent.setup().click(screen.getByRole('button', { name: resources.es.admin.refreshDashboard }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(within(card).getByText('25')).toBeInTheDocument()
    expect(screen.getByText(resources.es.admin.processingEmpty)).toBeInTheDocument()
  })

})
