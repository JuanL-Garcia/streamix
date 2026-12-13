import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import I18nProvider from '../../../i18n/I18nProvider'
import SeriesPagination from '../components/SeriesPagination'
afterEach(cleanup)
it('reutiliza enlaces con destino etiquetas y conserva búsqueda y filtros', () => {
  render(<MemoryRouter><I18nProvider initialLocale="es"><SeriesPagination pathname="/admin/tags" ariaLabel="Etiquetas"
    page={2} pages={20} queryString="q=accion&filter=complete" onPageChange={() => {}} /></I18nProvider></MemoryRouter>)
  expect(screen.getByRole('link', { name: 'Ir a la página 3' })).toHaveAttribute('href', '/admin/tags?q=accion&filter=complete&page=3')
  expect(screen.getByRole('link', { name: 'Ir a la página 2' })).toHaveAttribute('aria-current', 'page')
})
it('conserva el destino por defecto de series y las acciones anterior/siguiente', async () => {
  const changed = vi.fn()
  render(<MemoryRouter><I18nProvider initialLocale="es"><SeriesPagination page={2} pages={3} queryString="" onPageChange={changed} /></I18nProvider></MemoryRouter>)
  expect(screen.getByRole('link', { name: 'Ir a la página 1' })).toHaveAttribute('href', '/admin/series?page=1')
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Anterior' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(changed.mock.calls).toEqual([[1], [3]])
})
