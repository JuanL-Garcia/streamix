import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import I18nProvider from '../i18n/I18nProvider'
import { resources } from '../i18n/resources'
import AuthProvider from '../features/auth/context/AuthProvider'
import { authApi } from '../features/auth/api/authApi'
import AppRoutes from './AppRoutes'

vi.mock('../features/auth/api/authApi', () => ({
  authApi: { me: vi.fn(), register: vi.fn(), logout: vi.fn(), refresh: vi.fn() },
}))

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(authApi.me).mockReset()
})

function mount(path: string, locale: 'es' | 'en' = 'es') {
  return render(<I18nProvider initialLocale={locale}><MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter></I18nProvider>)
}

describe('Información legal pública', () => {
  it.each([
    ['/terminos', 'es', 'termsTitle'],
    ['/privacidad', 'es', 'privacyTitle'],
    ['/terminos', 'en', 'termsTitle'],
    ['/privacidad', 'en', 'privacyTitle'],
  ] as const)('abre %s en %s sin iniciar sesión', async (path, locale, key) => {
    mount(path, locale)
    const legal = resources[locale].legal
    expect(await screen.findByRole('heading', { level: 1, name: legal[key] })).toBeInTheDocument()
    expect(screen.queryByText('404')).not.toBeInTheDocument()
    expect(authApi.me).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: legal.contactLabel })).toBeInTheDocument()
    expect(screen.getByText(legal.contactFallback)).toBeInTheDocument()
    for (const link of within(screen.getByRole('navigation', { name: legal.navigation })).getAllByRole('link')) {
      const id = link.getAttribute('href')!.slice(1)
      expect(document.getElementById(id)).not.toBeNull()
    }
  })

  it('cambia el idioma del texto legal sin salir de la pantalla', async () => {
    mount('/privacidad')
    await screen.findByRole('heading', { level: 1, name: resources.es.legal.privacyTitle })
    await userEvent.setup().selectOptions(screen.getByRole('combobox', { name: resources.es.common.language }), 'en')
    expect(screen.getByRole('heading', { level: 1, name: resources.en.legal.privacyTitle })).toBeInTheDocument()
    expect(screen.getByText(resources.en.legal.privacyRetentionBody)).toBeInTheDocument()
  })

  it('abre los documentos desde el registro en otra pestaña y conserva sus campos', async () => {
    mount('/register')
    await screen.findByRole('heading', { name: resources.es.auth.registerTitle })
    const username = screen.getByRole('textbox', { name: resources.es.auth.username })
    await userEvent.setup().type(username, 'Mi usuario')
    const form = username.closest('form')!
    for (const path of ['/terminos', '/privacidad']) {
      const link = form.querySelector('a[href="' + path + '"]')!
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    expect(username).toHaveValue('Mi usuario')
  })
})
