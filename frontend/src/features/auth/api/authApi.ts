/** Valida los contratos de autenticación antes de exponer cuentas, sesiones y preferencias a React. */
import type { InterfaceLocale } from '../../../i18n/locales'
import { ApiError } from '../../../shared/api/ApiError'
import { httpRequest } from '../../../shared/api/httpClient'
import type { HttpResult } from '../../../shared/api/httpClient'
import type {
  AuthUser,
  LoginPayload,
  RegisterPayload,
  RegisterResponse,
  ResendVerificationResponse,
  SessionResponse,
  UpdatePreferencesPayload,
} from '../types/auth.types'

type RequestOptions = {
  locale: InterfaceLocale
  signal?: AbortSignal
}

type AuthenticatedOptions = RequestOptions & {
  token: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isSessionResponse(value: unknown): value is SessionResponse {
  if (!isRecord(value) || !isRecord(value.session)) return false

  return (
    typeof value.token === 'string' &&
    value.token.length > 0 &&
    isPositiveInteger(value.expires_in) &&
    isPositiveInteger(value.session.id) &&
    typeof value.session.expiresAt === 'string' &&
    Number.isFinite(Date.parse(value.session.expiresAt))
  )
}

function isAuthUser(value: unknown): value is AuthUser {
  if (!isRecord(value) || !isRecord(value.preferences)) {
    return false
  }

  const preferences = value.preferences

  return (
    isPositiveInteger(value.id) &&
    typeof value.email === 'string' &&
    Array.isArray(value.roles) &&
    value.roles.every((role) => typeof role === 'string') &&
    typeof preferences.interfaceLocale === 'string' &&
    isNullableString(preferences.preferredAudioLocale) &&
    isNullableString(preferences.preferredSubtitleLocale) &&
    typeof preferences.subtitlesEnabled === 'boolean' &&
    (preferences.adultContentEnabled === undefined ||
      typeof preferences.adultContentEnabled === 'boolean') &&
    isNullableString(value.createdAt)
  )
}

function isRegisterResponse(value: unknown): value is RegisterResponse {
  return (
    isRecord(value) &&
    value.code === 'REGISTRATION_PENDING_VERIFICATION' &&
    typeof value.message === 'string'
  )
}

function isResendResponse(value: unknown): value is ResendVerificationResponse {
  return (
    isRecord(value) &&
    value.code === 'VERIFICATION_RESEND_REQUESTED' &&
    typeof value.message === 'string'
  )
}

function invalidResponse(status: number): ApiError {
  return new ApiError({
    kind: 'response',
    status,
    code: 'INVALID_RESPONSE',
    message: 'Unexpected authentication response.',
  })
}

function requireData<T>(
  result: HttpResult<unknown>,
  expectedStatus: number,
  validate: (value: unknown) => value is T,
): T {
  if (result.status !== expectedStatus || !validate(result.data)) {
    throw invalidResponse(result.status)
  }

  return result.data
}

function requireToken(token: string): string {
  if (!token.trim()) {
    throw new TypeError('An authentication token is required.')
  }

  return token
}

export const authApi = {
  async login(payload: LoginPayload, options: RequestOptions): Promise<SessionResponse> {
    const result = await httpRequest('/api/login', {
      ...options,
      method: 'POST',
      body: {
        email: payload.email.trim(),
        password: payload.password,
      },
    })

    return requireData(result, 200, isSessionResponse)
  },

  async register(payload: RegisterPayload, options: RequestOptions): Promise<RegisterResponse> {
    const result = await httpRequest('/api/register', {
      ...options,
      method: 'POST',
      body: {
        username: payload.username.trim(),
        email: payload.email.trim(),
        password: payload.password,
        interfaceLocale: payload.interfaceLocale,
      },
    })

    return requireData(result, 201, isRegisterResponse)
  },

  async me(options: AuthenticatedOptions): Promise<AuthUser> {
    const result = await httpRequest('/api/me', {
      ...options,
      token: requireToken(options.token),
    })

    return requireData(result, 200, isAuthUser)
  },

  async updatePreferences(
    payload: UpdatePreferencesPayload,
    options: AuthenticatedOptions,
  ): Promise<AuthUser> {
    const result = await httpRequest('/api/me/preferences', {
      ...options,
      token: requireToken(options.token),
      method: 'PATCH',
      body: {
        interfaceLocale: payload.interfaceLocale,
        preferredAudioLocale: payload.preferredAudioLocale,
        preferredSubtitleLocale: payload.preferredSubtitleLocale,
        subtitlesEnabled: payload.subtitlesEnabled,
      },
    })

    return requireData(result, 200, isAuthUser)
  },

  async refresh(options: AuthenticatedOptions): Promise<SessionResponse> {
    const result = await httpRequest('/api/session/refresh', {
      ...options,
      token: requireToken(options.token),
      method: 'POST',
    })

    return requireData(result, 200, isSessionResponse)
  },

  async logout(options: AuthenticatedOptions): Promise<void> {
    const result = await httpRequest('/api/logout', {
      ...options,
      token: requireToken(options.token),
      method: 'POST',
    })

    if (result.status !== 204) {
      throw invalidResponse(result.status)
    }
  },

  async resendVerification(
    contextToken: string,
    options: RequestOptions,
  ): Promise<ResendVerificationResponse> {
    const result = await httpRequest('/api/verify-email/resend', {
      ...options,
      method: 'POST',
      body: { contextToken },
    })

    return requireData(result, 202, isResendResponse)
  },

  async updateInterfaceLocale(
    interfaceLocale: InterfaceLocale,
    options: AuthenticatedOptions,
  ): Promise<AuthUser> {
    const result = await httpRequest('/api/me/preferences', {
      ...options,
      token: requireToken(options.token),
      method: 'PATCH',
      body: {
        interfaceLocale,
      },
    })

    return requireData(result, 200, isAuthUser)
  },
}
