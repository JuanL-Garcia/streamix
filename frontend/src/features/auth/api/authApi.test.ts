import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { authApi } from './authApi'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const session = {
  token: 'test-token',
  expires_in: 3600,
  session: {
    id: 123,
    expiresAt: '2026-10-13T12:00:00-06:00',
  },
}

const user = {
  id: 123,
  email: 'demo@example.test',
  roles: ['ROLE_USER'],
  preferences: {
    interfaceLocale: 'es',
    preferredAudioLocale: null,
    preferredSubtitleLocale: null,
    subtitlesEnabled: true,
  },
  createdAt: '2026-10-13 11:00:00',
}

describe('authApi', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('login recorta el correo y conserva la contraseña', async () => {
    fetchMock.mockResolvedValue(jsonResponse(session))

    const result = await authApi.login(
      {
        email: ' demo@example.test ',
        password: ' contraseña con espacios ',
      },
      { locale: 'es' },
    )

    const [url, options] = fetchMock.mock.calls[0]

    expect(url).toBe(`${window.location.origin}/api/login`)
    expect(JSON.parse(String(options?.body))).toEqual({
      email: 'demo@example.test',
      password: ' contraseña con espacios ',
    })
    expect(result).toEqual(session)
  })

  it('registro envía idioma y devuelve verificación pendiente', async () => {
    const response = {
      code: 'REGISTRATION_PENDING_VERIFICATION',
      message: 'Check your email.',
    }

    fetchMock.mockResolvedValue(jsonResponse(response, 201))

    const result = await authApi.register(
      {
        username: ' demo ',
        email: ' demo@example.test ',
        password: 'ClaveDemo123!',
        interfaceLocale: 'en',
      },
      { locale: 'en' },
    )

    const options = fetchMock.mock.calls[0][1]

    expect(JSON.parse(String(options?.body))).toEqual({
      username: 'demo',
      email: 'demo@example.test',
      password: 'ClaveDemo123!',
      interfaceLocale: 'en',
    })
    expect(result).toEqual(response)
  })

  it('me acepta el contrato del usuario actual', async () => {
    fetchMock.mockResolvedValue(jsonResponse(user))

    await expect(
      authApi.me({ locale: 'es', token: 'test-token' }),
    ).resolves.toEqual(user)
  })

  it('preferencias omite campos ausentes y conserva null', async () => {
    fetchMock.mockResolvedValue(jsonResponse(user))

    await authApi.updatePreferences(
      { preferredSubtitleLocale: null },
      { locale: 'es', token: 'test-token' },
    )

    const options = fetchMock.mock.calls[0][1]

    expect(options?.method).toBe('PATCH')
    expect(JSON.parse(String(options?.body))).toEqual({
      preferredSubtitleLocale: null,
    })
  })

  it('renovación usa POST y devuelve la sesión', async () => {
    fetchMock.mockResolvedValue(jsonResponse(session))

    await expect(
      authApi.refresh({ locale: 'es', token: 'test-token' }),
    ).resolves.toEqual(session)

    const [url, options] = fetchMock.mock.calls[0]

    expect(url).toBe(
      `${window.location.origin}/api/session/refresh`,
    )
    expect(options?.method).toBe('POST')
    expect(options?.body).toBeUndefined()
  })

  it('logout acepta 204 sin cuerpo', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 204 }),
    )

    await expect(
      authApi.logout({ locale: 'es', token: 'test-token' }),
    ).resolves.toBeUndefined()
  })

  it('reenvío acepta la respuesta genérica 202', async () => {
    const response = {
      code: 'VERIFICATION_RESEND_REQUESTED',
      message: 'Solicitud recibida.',
    }

    fetchMock.mockResolvedValue(jsonResponse(response, 202))

    await expect(
      authApi.resendVerification(
        'a'.repeat(64),
        { locale: 'es' },
      ),
    ).resolves.toEqual(response)
    const options = fetchMock.mock.calls[0][1]
    expect(JSON.parse(String(options?.body))).toEqual({ contextToken: 'a'.repeat(64) })
    expect(new Headers(options?.headers).has('Authorization')).toBe(false)
  })

  it('rechaza una sesión con estructura inválida', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ token: 'test-token' }),
    )

    await expect(
      authApi.login(
        {
          email: 'demo@example.test',
          password: 'ClaveDemo123!',
        },
        { locale: 'es' },
      ),
    ).rejects.toMatchObject({
      kind: 'response',
      code: 'INVALID_RESPONSE',
    })
  })

  it('propaga el rechazo de una cuenta sin verificar', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Verifica tu correo.',
        },
        403,
      ),
    )

    await expect(
      authApi.login(
        {
          email: 'demo@example.test',
          password: 'ClaveDemo123!',
        },
        { locale: 'es' },
      ),
    ).rejects.toMatchObject({
      status: 403,
      code: 'EMAIL_NOT_VERIFIED',
    })
  })

  it('no envía solicitudes protegidas sin token', async () => {
    await expect(
      authApi.me({ locale: 'es', token: ' ' }),
    ).rejects.toBeInstanceOf(TypeError)

    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('guarda únicamente interfaceLocale y envía Bearer e idioma', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ...user, preferences: { ...user.preferences, interfaceLocale: 'en' } }))
    const result = await authApi.updateInterfaceLocale('en', { locale: 'en', token: 'preferences-token' })
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe(`${window.location.origin}/api/me/preferences`)
    expect(options?.method).toBe('PATCH')
    expect(JSON.parse(String(options?.body))).toEqual({ interfaceLocale: 'en' })
    const headers = new Headers(options?.headers)
    expect(headers.get('Authorization')).toBe('Bearer preferences-token')
    expect(headers.get('Accept-Language')).toBe('en')
    expect(result.preferences.interfaceLocale).toBe('en')
  })
  it('conserva el contexto temporal del 403 a través del cliente HTTP', async () => {
    const verification = { status: 'unverified', username: 'Demo', maskedEmail: 'd***@exa***.test', contextToken: 'b'.repeat(64), expiresIn: 600 }
    fetchMock.mockResolvedValue(jsonResponse({ code: 'EMAIL_NOT_VERIFIED', message: 'Pending', verification }, 403))
    await expect(authApi.login({ email: 'demo@example.test', password: 'Password123!' }, { locale: 'es' }))
      .rejects.toMatchObject({ status: 403, code: 'EMAIL_NOT_VERIFIED', verification })
  })})
