import type { TranslationKey } from '../../../i18n/resources'
import type { AuthUser } from './auth.types'


/**
 * Distinguimos almacenamiento vacío, inválido e inaccesible. Una sesión leída del navegador es candidata a restauración;
 * no demuestra autenticación. checking.errorKey permitirá presentar un problema de red y ofrecer reintento sin mostrar contenido privado.
 */

export type StoredSession = {
  version: 1
  token: string
  expiresAt: number
}

export type AuthState =
  | {
      status: 'checking'
      user: null
      session: null
      errorKey: TranslationKey | null
    }
  | {
      status: 'authenticated'
      user: AuthUser
      session: StoredSession
      errorKey: null
    }
  | {
      status: 'anonymous'
      user: null
      session: null
      errorKey: TranslationKey | null
    }

export type SessionReadResult =
  | { kind: 'empty' }
  | { kind: 'invalid' }
  | { kind: 'unavailable' }
  | { kind: 'available'; session: StoredSession }

export type SessionWriteResult =
  | { kind: 'saved' }
  | { kind: 'unavailable' }

export type LogoutResult =
  | 'revoked'
  | 'already-ended'
  | 'local-only'
