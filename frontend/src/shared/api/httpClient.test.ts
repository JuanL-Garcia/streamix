import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { ApiError } from './ApiError'
import { httpRequest } from './httpClient'

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  })
}

describe('httpRequest', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('envía JSON, idioma y Bearer', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 123 }))

    const result = await httpRequest<{ id: number }>(
      '/api/me/preferences',
      {
        method: 'PATCH',
        locale: 'en',
        token: 'test-token',
        body: { interfaceLocale: 'en' },
      },
    )

    const [url, options] = fetchMock.mock.calls[0]
    const headers = new Headers(options?.headers)

    expect(url).toBe(
      `${window.location.origin}/api/me/preferences`,
    )
    expect(headers.get('Accept-Language')).toBe('en')
    expect(headers.get('Authorization')).toBe('Bearer test-token')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(options?.credentials).toBe('same-origin')
    expect(options?.body).toBe('{"interfaceLocale":"en"}')
    expect(result.data).toEqual({ id: 123 })
  })

  it('envía FormData con Bearer sin forzar Content-Type ni serializar el archivo', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: { poster: 'http://localhost/poster.png' } }))
    const body = new FormData()
    body.append('poster', new File(['image'], 'poster.png', { type: 'image/png' }))
    await httpRequest('/api/series/1/poster', {
      method: 'POST', locale: 'es', token: 'test-token', body,
    })
    const options = fetchMock.mock.calls[0][1]
    expect(options?.body).toBe(body)
    expect(new Headers(options?.headers).has('Content-Type')).toBe(false)
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer test-token')
  })

  it('no agrega Authorization a una llamada pública', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'OK' }))

    await httpRequest('/api/register', {
      method: 'POST',
      locale: 'es',
      body: { username: 'demo' },
    })

    const options = fetchMock.mock.calls[0][1]
    const headers = new Headers(options?.headers)

    expect(headers.has('Authorization')).toBe(false)
  })

  it('acepta logout 204 sin cuerpo', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 204 }),
    )

    const result = await httpRequest('/api/logout', {
      method: 'POST',
      locale: 'es',
      token: 'test-token',
    })

    expect(result.status).toBe(204)
    expect(result.data).toBeUndefined()
  })

  it('conserva errores por campo', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          code: 'VALIDATION_ERROR',
          message: 'Revisa los campos.',
          errors: { email: 'Correo inválido.' },
        },
        422,
      ),
    )

    await expect(
      httpRequest('/api/register', {
        method: 'POST',
        locale: 'es',
        body: {},
      }),
    ).rejects.toMatchObject({
      kind: 'http',
      status: 422,
      code: 'VALIDATION_ERROR',
      fieldErrors: { email: 'Correo inválido.' },
    })
  })

  it('reconoce 401 sin código del backend', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ message: 'Expired JWT Token' }, 401),
    )

    await expect(
      httpRequest('/api/me', { locale: 'es' }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    })
  })

  it('expone Retry-After', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { code: 'RATE_LIMITED', message: 'Espera.' },
        429,
        { 'Retry-After': '90' },
      ),
    )

    await expect(
      httpRequest('/api/verify-email/resend', {
        method: 'POST',
        locale: 'es',
        body: { email: 'demo@example.test' },
      }),
    ).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 90,
    })
  })

  it('conserva el estado HTTP cuando recibe HTML de error', async () => {
    fetchMock.mockResolvedValue(
      new Response('<h1>Server error</h1>', {
        status: 500,
        headers: { 'Content-Type': 'text/html' },
      }),
    )

    await expect(
      httpRequest('/api/me', { locale: 'es' }),
    ).rejects.toMatchObject({
      kind: 'http',
      status: 500,
      message: 'HTTP 500',
    })
  })

  it('rechaza una respuesta exitosa con JSON malformado', async () => {
    fetchMock.mockResolvedValue(
      new Response('{"id":', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await expect(
      httpRequest('/api/me', { locale: 'es' }),
    ).rejects.toMatchObject({
      kind: 'response',
      code: 'INVALID_RESPONSE',
    })
  })

  it('distingue un fallo de red', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(
      httpRequest('/api/me', { locale: 'es' }),
    ).rejects.toMatchObject({
      kind: 'network',
      status: 0,
      code: 'NETWORK_ERROR',
    })
  })

  it('conserva la cancelación original', async () => {
    const cancellation = new DOMException('Cancelled', 'AbortError')
    fetchMock.mockRejectedValue(cancellation)

    await expect(
      httpRequest('/api/me', { locale: 'es' }),
    ).rejects.toBe(cancellation)
  })

  it('rechaza destinos externos antes de enviar credenciales', async () => {
    await expect(
      httpRequest('https://example.com/api/me', {
        locale: 'es',
        token: 'test-token',
      }),
    ).rejects.toBeInstanceOf(TypeError)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('crea errores identificables con instanceof', () => {
    const error = new ApiError({
      kind: 'http',
      status: 403,
      code: 'FORBIDDEN',
      message: 'Forbidden',
    })

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(Error)
  })
})
