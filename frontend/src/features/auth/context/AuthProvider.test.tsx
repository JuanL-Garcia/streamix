import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import { useI18n } from '../../../i18n/useI18n'
import { ApiError } from '../../../shared/api/ApiError'
import { authApi } from '../api/authApi'
import { useAuth } from '../hooks/useAuth'
import { writeStoredSession } from '../session/sessionStorage'
import type { AuthUser } from '../types/auth.types'
import AuthProvider from './AuthProvider'

vi.mock('../api/authApi', () => ({
  authApi: {
    me: vi.fn(),
    refresh: vi.fn(), updateInterfaceLocale: vi.fn(),
  },
}))

const key = 'streamix.authSession'

const account: AuthUser = {
  id: 123,
  email: 'demo@example.test',
  roles: ['ROLE_USER'],
  preferences: {
    interfaceLocale: 'en',
    preferredAudioLocale: 'ja',
    preferredSubtitleLocale: 'es',
    subtitlesEnabled: true,
  },
  createdAt: null,
}

function Probe() {
  const { state, retrySession } = useAuth()
  const { locale } = useI18n()

  return (
    <>
      <output aria-label="state">{state.status}</output>
      <output aria-label="user">{state.user?.id ?? ''}</output>
      <output aria-label="error">{state.errorKey ?? ''}</output>
      <output aria-label="locale">{locale}</output>

      <button
        type="button"
        onClick={() => void retrySession()}
      >
        Reintentar
      </button>
    </>
  )
}

function renderProvider() {
  return render(
    <I18nProvider initialLocale="es">
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </I18nProvider>,
  )
}

function seedSession(expiresAt = Date.now() + 3600_000) {
  writeStoredSession({
    version: 1,
    token: 'test-token',
    expiresAt,
  })
}

describe('AuthProvider: restauración', () => {
  const meMock = vi.mocked(authApi.me)

  let previousSession: string | null
  let previousLocale: string | null
  let previousLang: string
  let previousDir: string

  beforeEach(() => {
    previousSession = sessionStorage.getItem(key)
    previousLocale = localStorage.getItem('streamix.interfaceLocale')
    previousLang = document.documentElement.lang
    previousDir = document.documentElement.dir

    sessionStorage.removeItem(key)
    meMock.mockReset()
    vi.mocked(authApi.refresh).mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()

    if (previousSession === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, previousSession)

    if (previousLocale === null) {
      localStorage.removeItem('streamix.interfaceLocale')
    } else {
      localStorage.setItem('streamix.interfaceLocale', previousLocale)
    }

    document.documentElement.lang = previousLang
    document.documentElement.dir = previousDir
  })

  it('queda sin sesión cuando no existe un token guardado', async () => {
    renderProvider()

    await waitFor(() => {
      expect(screen.getByLabelText('state')).toHaveTextContent(
        'anonymous',
      )
    })

    expect(meMock).not.toHaveBeenCalled()
  })

  it('valida el token y aplica el idioma de la cuenta', async () => {
    seedSession()
    meMock.mockResolvedValue(account)

    renderProvider()

    await waitFor(() => {
      expect(screen.getByLabelText('state')).toHaveTextContent(
        'authenticated',
      )
    })

    expect(screen.getByLabelText('user')).toHaveTextContent('123')
    expect(screen.getByLabelText('locale')).toHaveTextContent('en')

    expect(meMock).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'test-token',
        locale: 'es',
      }),
    )

    expect(account.preferences.preferredAudioLocale).toBe('ja')
    expect(account.preferences.preferredSubtitleLocale).toBe('es')
  })

  it('elimina la sesión cuando Symfony responde 401', async () => {
    seedSession()

    meMock.mockRejectedValue(
      new ApiError({
        kind: 'http',
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Unauthorized',
      }),
    )

    renderProvider()

    await waitFor(() => {
      expect(screen.getByLabelText('state')).toHaveTextContent(
        'anonymous',
      )
    })

    expect(sessionStorage.getItem(key)).toBeNull()
    expect(screen.getByLabelText('error')).toHaveTextContent(
      'auth.sessionExpired',
    )
  })

  it('conserva el candidato ante fallo de red y permite reintentar', async () => {
    const user = userEvent.setup()
    seedSession()

    meMock
      .mockRejectedValueOnce(
        new ApiError({
          kind: 'network',
          status: 0,
          code: 'NETWORK_ERROR',
          message: 'Network failed',
        }),
      )
      .mockResolvedValueOnce(account)

    renderProvider()

    await waitFor(() => {
      expect(screen.getByLabelText('error')).toHaveTextContent(
        'auth.networkError',
      )
    })

    expect(screen.getByLabelText('state')).toHaveTextContent(
      'checking',
    )
    expect(screen.getByLabelText('user')).toBeEmptyDOMElement()
    expect(sessionStorage.getItem(key)).not.toBeNull()

    await user.click(
      screen.getByRole('button', { name: 'Reintentar' }),
    )

    await waitFor(() => {
      expect(screen.getByLabelText('state')).toHaveTextContent(
        'authenticated',
      )
    })
  })

  it('no consulta /me cuando el vencimiento local ya pasó', async () => {
    seedSession(Date.now() - 1)
    renderProvider()

    await waitFor(() => {
      expect(screen.getByLabelText('state')).toHaveTextContent(
        'anonymous',
      )
    })

    expect(meMock).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('descarta una respuesta anterior a un reintento', async () => {
    const user = userEvent.setup()
    seedSession()

    let resolveFirst!: (value: AuthUser) => void

    meMock
      .mockImplementationOnce(
        () =>
          new Promise<AuthUser>((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockResolvedValueOnce({ ...account, id: 456 })

    renderProvider()

    await waitFor(() => {
      expect(meMock).toHaveBeenCalledTimes(1)
    })

    expect(screen.getByLabelText('state')).toHaveTextContent(
      'checking',
    )

    await user.click(
      screen.getByRole('button', { name: 'Reintentar' }),
    )

    await waitFor(() => {
      expect(screen.getByLabelText('user')).toHaveTextContent('456')
    })

    await act(async () => {
      resolveFirst(account)
    })

    expect(screen.getByLabelText('user')).toHaveTextContent('456')
  })

  it('aborta la solicitud al desmontarse', async () => {
    seedSession()
    meMock.mockImplementation(() => new Promise(() => {}))

    const view = renderProvider()

    await waitFor(() => {
      expect(meMock).toHaveBeenCalledTimes(1)
    })

    const signal = meMock.mock.calls[0][0].signal

    view.unmount()

    expect(signal?.aborted).toBe(true)
  })
})
