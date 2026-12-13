import { describe, expect, it } from 'vitest'
import { ApiError } from '../../../shared/api/ApiError'
import { mapAuthError } from './mapAuthError'

describe('mapAuthError', () => {
  it('usa el código estable de cuenta sin verificar', () => {
    const result = mapAuthError(
      new ApiError({
        kind: 'http',
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Texto recibido del servidor.',
      }),
      'login',
    )

    expect(result?.messageKey).toBe('auth.emailNotVerified')
  })

  it('distingue credenciales inválidas de sesión no disponible', () => {
    const error = new ApiError({
      kind: 'http',
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Unauthorized',
    })

    expect(mapAuthError(error, 'login')?.messageKey).toBe(
      'auth.invalidCredentials',
    )

    expect(mapAuthError(error, 'session')?.messageKey).toBe(
      'auth.sessionExpired',
    )
  })

  it('no interpreta cualquier 403 como correo sin verificar', () => {
    const result = mapAuthError(
      new ApiError({
        kind: 'http',
        status: 403,
        code: 'FORBIDDEN',
        message: 'Forbidden',
      }),
      'preferences',
    )

    expect(result?.messageKey).toBe('auth.forbidden')
  })

  it('traduce el error por campo de correo duplicado', () => {
    const result = mapAuthError(
      new ApiError({
        kind: 'http',
        status: 409,
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'El correo ya existe.',
        fieldErrors: { email: 'Texto del servidor.' },
      }),
      'register',
    )

    expect(result?.fieldErrorKeys.email).toBe('auth.emailExists')
  })

  it('conserva Retry-After', () => {
    const result = mapAuthError(
      new ApiError({
        kind: 'http',
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Espera.',
        retryAfterSeconds: 90,
      }),
      'resend',
    )

    expect(result).toMatchObject({
      messageKey: 'auth.rateLimited',
      retryAfterSeconds: 90,
    })
  })

  it('ignora cancelaciones', () => {
    expect(
      mapAuthError(
        new DOMException('Cancelled', 'AbortError'),
        'session',
      ),
    ).toBeNull()
  })
})