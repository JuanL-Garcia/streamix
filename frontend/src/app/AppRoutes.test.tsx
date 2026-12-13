//import { useEffect } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import I18nProvider from '../i18n/I18nProvider'
import AuthProvider from '../features/auth/context/AuthProvider'

import {
  MemoryRouter,
  useLocation,
  useNavigate,
} from 'react-router'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'
import AppRoutes from './AppRoutes'

function HistoryControls() {
  const navigate = useNavigate()
  const location = useLocation()

  return (
    <>
      <button type="button" onClick={() => navigate(-1)}>
        Atrás de prueba
      </button>

      <button type="button" onClick={() => navigate(1)}>
        Adelante de prueba
      </button>

      <output aria-label="Ruta actual">
        {location.pathname}
      </output>
    </>
  )
}

/*
function FocusOnRouteChange() {
  const location = useLocation()

  useEffect(() => {
    // Facilita que teclado y lectores de pantalla encuentren la nueva página.
    const heading = document.querySelector<HTMLElement>('main h1')

    if (!heading) return

    heading.setAttribute('tabindex', '-1')
    heading.focus()
  }, [location.pathname])

  return null
}
*/

function renderRoute(path: string) {
  return render(
    <I18nProvider initialLocale="es">
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <AppRoutes />
          <HistoryControls />
        </AuthProvider>
      </MemoryRouter>
    </I18nProvider>,
  )
}

describe('AppRoutes', () => {
  let savedLocale: string | null
  let savedTitle: string
  let savedLang: string
  let savedDir: string
  let savedSession: string | null

  beforeEach(() => {
    savedLocale = localStorage.getItem('streamix.interfaceLocale')
    savedTitle = document.title
    savedLang = document.documentElement.lang
    savedDir = document.documentElement.dir
    savedSession =sessionStorage.getItem('streamix.authSession')
    sessionStorage.removeItem('streamix.authSession')
  })

  afterEach(() => {
    if (savedLocale === null) {
      localStorage.removeItem('streamix.interfaceLocale')
    } else {
      localStorage.setItem('streamix.interfaceLocale', savedLocale)
    }

    if (savedSession === null) {
      sessionStorage.removeItem('streamix.authSession')
    } else {
      sessionStorage.setItem('streamix.authSession', savedSession)
    }

    document.title = savedTitle
    document.documentElement.lang = savedLang
    document.documentElement.dir = savedDir
  })

  it.each([
    ['/login', 'Inicia sesión'],
    ['/register', 'Crea tu cuenta'],
    ['/verify-email/pending', 'Revisa tu correo'],
    ['/no-existe', 'Página no encontrada'],
  ])('abre directamente %s', async (path, heading) => {
    renderRoute(path)

    expect(
      await screen.findByRole('heading', { name: heading }),
    ).toBeInTheDocument()
  })

  it('redirige la entrada raíz hacia login', async () => {
    renderRoute('/')

    expect(
      await screen.findByRole('heading', { name: 'Inicia sesión' }),
    ).toBeInTheDocument()

    expect(screen.getByLabelText('Ruta actual')).toHaveTextContent(
      '/login',
    )
  })

  it('navega entre login y registro y permite atrás/adelante', async () => {
    const user = userEvent.setup()
    renderRoute('/login')

    await user.click(
      await screen.findByRole('link', { name: 'Regístrate' }),
    )

    expect(
    await screen.findByRole('heading', { name: 'Crea tu cuenta' }),
  ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Atrás de prueba' }),
    )

    expect(
      await screen.findByRole('heading', { name: 'Inicia sesión' }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Adelante de prueba' }),
    )

    expect(
      await screen.findByRole('heading', { name: 'Crea tu cuenta' }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('link', { name: 'Inicia sesión' }),
    )

    expect(
      screen.getByRole('heading', { name: 'Inicia sesión' }),
    ).toBeInTheDocument()
  })

  it('muestra el resultado en español y permite volver al login', async () => {
    const user = userEvent.setup()

    renderRoute('/verify-email?result=success&locale=es')

    expect(
      screen.getByRole('heading', {
        name: '¡Tu correo está verificado!',
      }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('link', { name: 'Ir a iniciar sesión' }),
    )

    expect(
      await screen.findByRole('heading', { name: 'Inicia sesión' }),
    ).toBeInTheDocument()
  })

  it('muestra el resultado en inglés', () => {
    renderRoute('/verify-email?result=success&locale=en')

    expect(
      screen.getByRole('heading', {
        name: 'Your email is verified!',
      }),
    ).toBeInTheDocument()
  })

  it('cambia el idioma sin perder el resultado', async () => {
    const user = userEvent.setup()

    renderRoute('/verify-email?result=success&locale=es')

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Idioma' }),
      'en',
    )

    expect(
      screen.getByRole('heading', {
        name: 'Your email is verified!',
      }),
    ).toBeInTheDocument()

    expect(document.documentElement.lang).toBe('en')
    expect(
      localStorage.getItem('streamix.interfaceLocale'),
    ).toBe('en')
  })
})