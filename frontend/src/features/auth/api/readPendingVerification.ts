/** Extrae el contexto de verificación pendiente de una respuesta válida del servidor. */
import { ApiError } from '../../../shared/api/ApiError'
import type { PendingVerification } from '../types/verification.types'

export function readPendingVerification(error: unknown): PendingVerification | null {
  if (
    !(error instanceof ApiError) ||
    error.kind !== 'http' ||
    error.status !== 403 ||
    error.code !== 'EMAIL_NOT_VERIFIED'
  )
    return null

  const value = error.verification
  if (
    typeof value !== 'object' ||
    value === null ||
    !('status' in value) ||
    !('username' in value) ||
    !('maskedEmail' in value) ||
    !('contextToken' in value) ||
    !('expiresIn' in value)
  )
    return null

  if (
    value.status !== 'unverified' ||
    typeof value.username !== 'string' ||
    typeof value.maskedEmail !== 'string' ||
    typeof value.contextToken !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.contextToken) ||
    typeof value.expiresIn !== 'number' ||
    !Number.isInteger(value.expiresIn) ||
    value.expiresIn <= 0 ||
    value.expiresIn > 600
  )
    return null

  return {
    status: 'unverified',
    username: value.username,
    maskedEmail: value.maskedEmail,
    contextToken: value.contextToken,
    expiresAt: Date.now() + value.expiresIn * 1000,
  }
}
