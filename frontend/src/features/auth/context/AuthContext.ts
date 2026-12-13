/** Define el contrato compartido de autenticación, solicitudes privadas y preferencias. */
import type { AuthUser } from '../types/auth.types'
import type { PendingVerification } from '../types/verification.types'
import { createContext } from 'react'
import type { InterfaceLocale } from '../../../i18n/locales'
import type { TranslationKey } from '../../../i18n/resources'
import type { AuthState } from '../types/session.types'
import type { LoginPayload } from '../types/auth.types'
import type { PrivateRequest } from '../types/privateRequest.types'

export type AuthContextValue = {
  pendingVerification: PendingVerification | null
  clearPendingVerification: () => void
  state: AuthState
  persistenceAvailable: boolean
  isLoggingOut: boolean
  logout: () => Promise<void>
  isLoggingIn: boolean
  login: (payload: LoginPayload) => Promise<void>
  retrySession: () => Promise<void>
  isSavingInterfaceLocale: boolean
  interfaceLocaleErrorKey: TranslationKey | null
  saveInterfaceLocale: (locale: InterfaceLocale) => Promise<void>
  acceptPlaybackPreferences: (user: AuthUser) => void
  privateRequest: PrivateRequest
}

export const AuthContext = createContext<AuthContextValue | null>(null)
