import { ApiError } from '../../../shared/api/ApiError'
import type { TranslationKey } from '../../../i18n/resources'

type AuthErrorContext =
  | 'login'
  | 'register'
  | 'session'
  | 'preferences'
  | 'resend'

export type LocalizedAuthError = {
  messageKey: TranslationKey
  fieldErrorKeys: Record<string, TranslationKey>
  retryAfterSeconds?: number
}

const codeKeys: Partial<Record<string, TranslationKey>> = {
  INVALID_CREDENTIALS: 'auth.invalidCredentials',
  EMAIL_NOT_VERIFIED: 'auth.emailNotVerified',
  EMAIL_ALREADY_REGISTERED: 'auth.emailExists',
  INVALID_EMAIL: 'auth.emailInvalid',
  UNSUPPORTED_INTERFACE_LOCALE: 'auth.interfaceLocaleInvalid',
  RATE_LIMITED: 'auth.rateLimited',
  VALIDATION_ERROR: 'auth.reviewFields',
  NETWORK_ERROR: 'auth.networkError',
}

const fieldKeys: Partial<Record<string, TranslationKey>> = {
  username: 'auth.usernameInvalid',
  email: 'auth.emailInvalid',
  password: 'auth.passwordInvalid',
  interfaceLocale: 'auth.interfaceLocaleInvalid',
}

function isCancellation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  )
}

export function mapAuthError(
  error: unknown,
  context: AuthErrorContext,
): LocalizedAuthError | null {
  if (isCancellation(error)) return null

  if (!(error instanceof ApiError)) {
    return {
      messageKey: 'auth.unexpectedError',
      fieldErrorKeys: {},
    }
  }

  if (error.kind === 'network') {
    return {
      messageKey: 'auth.networkError',
      fieldErrorKeys: {},
    }
  }

  if (error.kind === 'response') {
    return {
      messageKey: 'auth.unexpectedError',
      fieldErrorKeys: {},
    }
  }

  let messageKey = codeKeys[error.code]

  if (!messageKey) {
    if (error.status === 401) {
      messageKey =
        context === 'login'
          ? 'auth.invalidCredentials'
          : 'auth.sessionExpired'
    } else if (error.status === 403) {
      messageKey = 'auth.forbidden'
    } else if (error.status === 429) {
      messageKey = 'auth.rateLimited'
    } else {
      messageKey = 'auth.unexpectedError'
    }
  }

  const fieldErrorKeys: Record<string, TranslationKey> = {}

  // El backend actualmente proporciona textos por campo.
  // Usamos nombres de campo, sin intentar interpretar esos textos.
  if (context === 'register' || context === 'preferences') {
    for (const field of Object.keys(error.fieldErrors)) {
      const key = fieldKeys[field]

      if (key) fieldErrorKeys[field] = key
    }
  }

  if (
    error.code === 'EMAIL_ALREADY_REGISTERED' &&
    context === 'register'
  ) {
    fieldErrorKeys.email = 'auth.emailExists'
  }

  return {
    messageKey,
    fieldErrorKeys,
    retryAfterSeconds: error.retryAfterSeconds,
  }
}