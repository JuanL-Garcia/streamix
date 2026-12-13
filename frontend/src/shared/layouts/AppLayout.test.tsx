import I18nProvider from '../../i18n/I18nProvider'
import { APP_VERSION } from '../config/release'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import AppLayout from './AppLayout'

describe('AppLayout', () => {
  it('presenta cabecera, contenido y enlace para saltar al contenido', () => {
    render(
      <I18nProvider initialLocale="es"><MemoryRouter>
        <AppLayout
          homeLabel="Inicio de Streamix"
          skipLabel="Saltar al contenido"
        >
          <h1>Mi catálogo</h1>
        </AppLayout>
      </MemoryRouter></I18nProvider>,
    )

    expect(screen.getByRole('banner')).toBeInTheDocument()

    expect(
      screen.getByRole('link', { name: 'Inicio de Streamix' }),
    ).toHaveAttribute('href', '/')

    const main = screen.getByRole('main')

    expect(main).toHaveAttribute('id', 'app-content')
    expect(main).toHaveAttribute('tabindex', '-1')

    expect(
      screen.getByRole('link', { name: 'Saltar al contenido' }),
    ).toHaveAttribute('href', '#app-content')

    expect(
      screen.getByRole('heading', { name: 'Mi catálogo' }),
    ).toBeInTheDocument()

    expect(within(screen.getByRole('banner')).queryByRole('navigation')).not.toBeInTheDocument()
    const footer = screen.getByRole('contentinfo')
    expect(within(footer).getByRole('link', { name: 'Acerca de' })).toHaveAttribute('href', '/about')
    expect(within(footer).queryByRole('link', { name: 'Esta versión' })).not.toBeInTheDocument()
    expect(within(footer).getByRole('link', { name: 'Documentación' })).toHaveAttribute('href', 'https://github.com/JuanL-Garcia/streamix/blob/main/README.md')
    expect(within(footer).getByText('© 2026 Streamix')).toBeInTheDocument()
    expect(within(footer).getByText('Versión ' + APP_VERSION)).toBeInTheDocument()
  })

  it('admite navegación y acciones proporcionadas por la página', () => {
    render(
      <I18nProvider initialLocale="es"><MemoryRouter>
        <AppLayout
          homeLabel="Inicio"
          skipLabel="Saltar al contenido"
          navigationLabel="Principal"
          navigation={<a href="/catalogo">Catálogo</a>}
          actions={<button type="button">Mi cuenta</button>}
        >
          <h1>Contenido</h1>
        </AppLayout>
      </MemoryRouter></I18nProvider>,
    )

    expect(
      screen.getByRole('navigation', { name: 'Principal' }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', { name: 'Mi cuenta' }),
    ).toBeInTheDocument()
  })
})