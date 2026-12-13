import { sendMultipart } from './uploadTransport'
import type { InterfaceLocale } from '../../i18n/locales'
import { ApiError } from './ApiError'
import type { FieldErrors } from './ApiError'

export type HttpOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  locale: InterfaceLocale
  token?: string
  onUploadProgress?: (loaded: number, total: number | null) => void
  keepalive?: boolean
  signal?: AbortSignal
}

export type HttpResult<T> = {
  status: number
  data: T | undefined
  retryAfterSeconds: number | undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function readFieldErrors(value: unknown): FieldErrors {
  if (!isRecord(value)) return {}

  const entries = Object.entries(value).flatMap(([field, message]) => {
    if (typeof message === 'string') {
      return [[field, message]]
    }

    if (Array.isArray(message)) {
      const messages = message.filter(
        (item): item is string => typeof item === 'string',
      )

      if (messages.length > 0) {
        return [[field, messages.join(' ')]]
      }
    }

    return []
  })

  return Object.fromEntries(entries)
}

function readRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined

  const trimmed = value.trim()

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed)
    return Number.isFinite(seconds) ? seconds : undefined
  }

  const timestamp = Date.parse(trimmed)

  if (!Number.isFinite(timestamp)) return undefined

  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000))
}

function fallbackCode(status: number): string {
  switch (status) {
    case 401:
      return 'UNAUTHORIZED'
    case 403:
      return 'FORBIDDEN'
    case 429:
      return 'RATE_LIMITED'
    default:
      return 'HTTP_ERROR'
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  )
}

export async function httpRequest<T = unknown>(
  path: string,
  {
    method = 'GET',
    body,
    locale,
    token,
    signal,
    keepalive,
    onUploadProgress,
  }: HttpOptions,
): Promise<HttpResult<T>> {
  // El cliente solamente realiza llamadas a la API del mismo origen.
  const url = new URL(path, window.location.origin)

  if (
    !path.startsWith('/api/') ||
    url.origin !== window.location.origin ||
    !url.pathname.startsWith('/api/')
  ) {
    throw new TypeError('Expected a relative API path.')
  }

  if (method === 'GET' && body !== undefined) {
    throw new TypeError('GET requests cannot include a body.')
  }

  const headers = new Headers({
    Accept: 'application/json',
    'Accept-Language': locale,
  })

  let serializedBody: BodyInit | undefined

  if (body instanceof FormData) {
    serializedBody = body
  } else if (body !== undefined) {
    const json = JSON.stringify(body)

    if (json === undefined) {
      throw new TypeError('The request body must be JSON serializable.')
    }

    serializedBody = json
    headers.set('Content-Type', 'application/json')
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let response: Response
  let responseText: string

  try {
    response = body instanceof FormData && onUploadProgress ? await sendMultipart(url, method, headers, body, signal, onUploadProgress) : await fetch(url.href, {
      method,
      headers,
      body: serializedBody,
      signal,
      keepalive,
      credentials: 'same-origin',
      redirect: 'error',
    })

    responseText =
      response.status === 204 ? '' : await response.text()
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw error
    }

    throw new ApiError({
      kind: 'network',
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Network request failed.',
    })
  }

  const retryAfterSeconds = readRetryAfter(
    response.headers.get('Retry-After'),
  )

  let payload: unknown
  let validJson = false

  const contentType = response.headers.get('Content-Type') ?? ''
  const isJson = /(?:\/|\+)json(?:\s*;|$)/i.test(contentType)

  if (responseText !== '' && isJson) {
    try {
      payload = JSON.parse(responseText)
      validJson = true
    } catch {
      // Conservamos el estado HTTP aunque el servidor envíe JSON inválido.
    }
  }

  if (!response.ok) {
    const errorBody = isRecord(payload) ? payload : {}

    const message =
      typeof errorBody.message === 'string'
        ? errorBody.message
        : typeof errorBody.error === 'string'
          ? errorBody.error
          : `HTTP ${response.status}`

    throw new ApiError({
      kind: 'http',
      status: response.status,
      code:
        typeof errorBody.code === 'string'
          ? errorBody.code
          : fallbackCode(response.status),
      message,
      verification: errorBody.verification,
      fieldErrors: readFieldErrors(errorBody.errors),
      retryAfterSeconds,
    })
  }

  if (response.status === 204) {
    return {
      status: response.status,
      data: undefined,
      retryAfterSeconds,
    }
  }

  if (!validJson) {
    throw new ApiError({
      kind: 'response',
      status: response.status,
      code: 'INVALID_RESPONSE',
      message: 'Expected a valid JSON response.',
    })
  }

  return {
    status: response.status,
    data: payload as T,
    retryAfterSeconds,
  }
}
