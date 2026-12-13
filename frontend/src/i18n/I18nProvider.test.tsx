import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from './I18nProvider'
import { useI18n } from './useI18n'
import { getInitialLocale, resolveInterfaceLocale, supportedLocales } from './locales'
import { resources } from './resources'
import LanguageSelector from '../shared/components/LanguageSelector'
import VerifyEmailPage from '../features/auth/VerifyEmailPage'
import { ApiError } from '../shared/api/ApiError'
import { mapAuthError } from '../features/auth/api/mapAuthError'

const storageKey = 'streamix.interfaceLocale'

function Probe() {
  const { locale, t, formatDate, formatNumber } = useI18n()
  return (
    <>
      <LanguageSelector />
      <output aria-label="locale">{locale}</output>
      <h1>{t('auth.loginTitle')}</h1>
      <output aria-label="number">{formatNumber(1234.5, { minimumFractionDigits: 2 })}</output>
      <output aria-label="date">{formatDate(new Date('2026-10-14T12:00:00Z'), {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC',
      })}</output>
    </>
  )
}

let savedLocale: string | null
let savedLang: string
let savedDir: string
let savedTitle: string

beforeEach(() => {
  savedLocale = localStorage.getItem(storageKey)
  savedLang = document.documentElement.lang
  savedDir = document.documentElement.dir
  savedTitle = document.title
  localStorage.removeItem(storageKey)
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-MX'])
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  if (savedLocale === null) localStorage.removeItem(storageKey)
  else localStorage.setItem(storageKey, savedLocale)
  document.documentElement.lang = savedLang
  document.documentElement.dir = savedDir
  document.title = savedTitle
})

describe('resolución de idiomas', () => {
  it.each([
    ['es-MX', 'es'], ['EN_us', 'en'], [' en-GB ', 'en'],
    ['fr-FR', null], ['', null], [null, null],
  ])('resuelve %s a %s', (value, expected) => {
    expect(resolveInterfaceLocale(value)).toBe(expected)
  })

  it('prioriza la elección guardada sobre el navegador', () => {
    localStorage.setItem(storageKey, 'en')
    expect(getInitialLocale()).toBe('en')
  })

  it('ignora una elección guardada incompatible y consulta el navegador', () => {
    localStorage.setItem(storageKey, 'fr')
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE', 'en-GB'])
    expect(getInitialLocale()).toBe('en')
  })

  it('usa español cuando no hay idiomas compatibles', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE'])
    expect(getInitialLocale()).toBe('es')
  })

  it('funciona aunque la lectura y escritura de almacenamiento fallen', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US'])
    render(<I18nProvider><Probe /></I18nProvider>)
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('proveedor global', () => {
  it('cambia sin desmontar el contenido y persiste al volver a montar', async () => {
    const user = userEvent.setup()
    const view = render(
      <I18nProvider><Probe /><input aria-label="draft" defaultValue="conservar" /></I18nProvider>,
    )
    const draft = screen.getByLabelText('draft')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Idioma' }), 'en')
    expect(screen.getByLabelText('draft')).toBe(draft)
    expect(draft).toHaveValue('conservar')
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(localStorage.getItem(storageKey)).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
    view.unmount()
    render(<I18nProvider><Probe /></I18nProvider>)
    expect(screen.getByLabelText('locale')).toHaveTextContent('en')
  })

  it.each(['es', 'en'] as const)('formatea números y fechas en %s', (locale) => {
    render(<I18nProvider initialLocale={locale}><Probe /></I18nProvider>)
    const region = locale === 'es' ? 'es-MX' : 'en-US'
    expect(screen.getByLabelText('number')).toHaveTextContent(
      new Intl.NumberFormat(region, { minimumFractionDigits: 2 }).format(1234.5),
    )
    expect(screen.getByLabelText('date')).toHaveTextContent(
      new Intl.DateTimeFormat(region, {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC',
      }).format(new Date('2026-10-14T12:00:00Z')),
    )
  })

  it('usa español si falta una traducción inglesa en ejecución', () => {
    const original = resources.en.auth.loginTitle
    try {
      Reflect.deleteProperty(resources.en.auth, 'loginTitle')
      render(<I18nProvider initialLocale="en"><Probe /></I18nProvider>)
      expect(screen.getByRole('heading', { name: resources.es.auth.loginTitle })).toBeInTheDocument()
    } finally {
      resources.en.auth.loginTitle = original
    }
  })

  it('todos los idiomas tienen las mismas claves y textos no vacíos', () => {
    for (const language of supportedLocales) {
      for (const module of ['common', 'auth'] as const) {
        const messages = resources[language.code][module]
        expect(Object.keys(messages).sort()).toEqual(Object.keys(resources.es[module]).sort())
        for (const message of Object.values(messages)) expect(message.trim().length).toBeGreaterThan(0)
      }
    }
  })
})

describe('verificación y errores de API', () => {
  it('aplica el idioma de la URL y conserva el resultado al cambiarlo', async () => {
    const user = userEvent.setup()
    render(
      <I18nProvider initialLocale="es">
        <MemoryRouter initialEntries={['/verify-email?result=success&locale=en']}>
          <VerifyEmailPage />
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'Your email is verified!' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es')
    expect(await screen.findByRole('heading', { name: '¡Tu correo está verificado!' })).toBeInTheDocument()
    expect(localStorage.getItem(storageKey)).toBe('es')
  })

  it('ignora un idioma de URL incompatible sin perder la elección global', () => {
    render(
      <I18nProvider initialLocale="en">
        <MemoryRouter initialEntries={['/verify-email?result=success&locale=fr']}>
          <VerifyEmailPage />
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(screen.getByRole('heading', { name: 'Your email is verified!' })).toBeInTheDocument()
  })

  it('un error de API visible cambia de idioma mediante su clave', async () => {
    const user = userEvent.setup()
    const mapped = mapAuthError(new ApiError({
      kind: 'http', status: 403, code: 'EMAIL_NOT_VERIFIED', message: 'Server message',
    }), 'login')
    function ErrorProbe() {
      const { t } = useI18n()
      return <><LanguageSelector /><p role="alert">{mapped ? t(mapped.messageKey) : ''}</p></>
    }
    render(<I18nProvider initialLocale="es"><ErrorProbe /></I18nProvider>)
    expect(screen.getByRole('alert')).toHaveTextContent(resources.es.auth.emailNotVerified)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Idioma' }), 'en')
    expect(screen.getByRole('alert')).toHaveTextContent(resources.en.auth.emailNotVerified)
  })
})
