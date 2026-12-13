import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import I18nProvider from '../../../i18n/I18nProvider'
import HomePage from './HomePage'

const mock = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('../../auth/hooks/useAuth', () => ({
  useAuth: () => ({
    privateRequest: mock.request,
    persistenceAvailable: true,
    state: { status: 'authenticated', user: { id: 42, roles: ['ROLE_USER'], preferences: { adultContentEnabled: false } } },
  }),
}))
vi.mock('../components/CatalogLayout', () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('../../admin/components/TagMultiSelect', () => ({ default: () => null }))
vi.mock('../../admin/api/seriesApi', () => ({
  listTagOptions: async () => [],
  normalizeSeriesQuery: (params: URLSearchParams) => new URLSearchParams(params),
}))

const series = (id: number) => ({
  id, title: 'Serie ' + id, description: null, poster: null, ageLabel: 'PG-13', ageRating: 13, tags: [], publishedAt: null,
})
function response(page: number) {
  return {
    featured: [series(1)],
    continueWatching: [{ ...series(1), videoPublicId: 'episode-1', episodeNumber: 2, seasonNumber: 1, duration: 600, positionSeconds: 120, thumbnail: null }],
    data: [series(page === 1 ? 2 : 3)],
    pagination: { page, pages: 2, limit: 1, total: 2 },
    adultContentEnabled: false,
  }
}
function mount(path = '/', locale: 'es' | 'en' = 'es') {
  return render(<I18nProvider initialLocale={locale}><MemoryRouter initialEntries={[path]}><HomePage /></MemoryRouter></I18nProvider>)
}

beforeEach(() => {
  mock.request.mockReset()
  mock.request.mockImplementation(async (path: string) => ({
    data: response(Number(new URL(path, 'http://localhost').searchParams.get('page') ?? 1)),
  }))
})

describe('Catálogo completo en el inicio', () => {
  it('muestra las tarjetas del catálogo debajo del personalizador sin necesitar una búsqueda', async () => {
    mount()
    const heading = await screen.findByRole('heading', { name: 'Todo el contenido' })
    const section = heading.closest('section')!
    expect(within(section).getByRole('button', { name: /Serie 2/ })).toBeInTheDocument()
    const filter = within(section).getByText('Personalizar búsqueda').closest('details')!
    expect(filter.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Continuar viendo' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Recién publicado' })).toBeInTheDocument()
  })

  it('pagina el catálogo sin ocultar el banner ni continuar viendo', async () => {
    mount()
    await screen.findByRole('heading', { name: 'Todo el contenido' })
    await userEvent.setup().click(within(screen.getByRole('navigation', { name: 'Páginas del catálogo' })).getByRole('button', { name: 'Siguiente' }))
    await waitFor(() => expect(mock.request.mock.calls.some(([path]) => String(path).includes('page=2'))).toBe(true))
    const heading = await screen.findByRole('heading', { name: 'Todo el contenido' })
    expect(within(heading.closest('section')!).getByRole('button', { name: /Serie 3/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Recién publicado' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Continuar viendo' })).toBeInTheDocument()
  })

  it('conserva el listado de búsqueda y los controles de paginación en inglés', async () => {
    mount('/?search=Serie', 'en')
    await screen.findByRole('heading', { name: /Search results/ })
    expect(screen.queryByRole('heading', { name: 'All content' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Continue watching' })).not.toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Catalog pages' })).toBeInTheDocument()
    expect(mock.request.mock.calls[0][0]).toContain('locale=en')
  })
})
