import type { SessionResponse } from '../types/auth.types'
import type {
  SessionReadResult,
  SessionWriteResult,
  StoredSession,
} from '../types/session.types'

/**
 * MÓDULO DE ALMACENAMIENTO DE SESIÓN.
 *
 * Guardamos únicamente token y vencimiento, sin contraseñas ni copia del usuario. Al restaurar obtendremos el usuario desde /api/me.
 * El vencimiento local sirve para programar el ciclo de sesión; Symfony conserva la autoridad. El reloj del dispositivo puede estar
 * desajustado y el almacenamiento puede manipularse.
 * Si sessionStorage está bloqueado, el futuro proveedor podrá conservar la sesión solo en memoria e informar que no se restaurará al recargar.
 */

const STORAGE_KEY = 'streamix.authSession'

function isStoredSession(value: unknown): value is StoredSession {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return false
  }

  const session = value as Record<string, unknown>

  return (
    session.version === 1 &&
    typeof session.token === 'string' &&
    session.token.trim().length > 0 &&
    typeof session.expiresAt === 'number' &&
    Number.isSafeInteger(session.expiresAt) &&
    session.expiresAt > 0
  )
}

export function createStoredSession(
  response: SessionResponse,
  receivedAt = Date.now(),
): StoredSession {
  const serverExpiration = Date.parse(response.session.expiresAt)
  const relativeExpiration =
    receivedAt + response.expires_in * 1000

  const expiresAt = Math.min(
    serverExpiration,
    relativeExpiration,
  )

  if (
    !response.token.trim() ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= receivedAt
  ) {
    throw new TypeError('Invalid session expiration.')
  }

  return {
    version: 1,
    token: response.token,
    expiresAt,
  }
}

export function readStoredSession(): SessionReadResult {
  let raw: string | null

  try {
    raw = window.sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return { kind: 'unavailable' }
  }

  if (raw === null) return { kind: 'empty' }

  try {
    const value: unknown = JSON.parse(raw)

    if (!isStoredSession(value)) {
      clearStoredSession()
      return { kind: 'invalid' }
    }

    return { kind: 'available', session: value }
  } catch {
    clearStoredSession()
    return { kind: 'invalid' }
  }
}

export function writeStoredSession(
  session: StoredSession,
): SessionWriteResult {
  if (!isStoredSession(session)) {
    throw new TypeError('Invalid session data.')
  }

  // Construimos el objeto explícitamente: no guardamos propiedades extra.
  const value: StoredSession = {
    version: 1,
    token: session.token,
    expiresAt: session.expiresAt,
  }

  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(value),
    )

    return { kind: 'saved' }
  } catch {
    return { kind: 'unavailable' }
  }
}

export function clearStoredSession(): boolean {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
    return true
  } catch {
    return false
  }
}

export function isSessionExpired(
  session: StoredSession,
  now = Date.now(),
): boolean {
  return session.expiresAt <= now
}
