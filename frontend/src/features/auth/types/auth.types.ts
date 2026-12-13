/** Describe los contratos de cuenta, preferencias y sesión intercambiados con la API. */
import type { InterfaceLocale } from '../../../i18n/locales'

export type LoginPayload = {
  email: string
  password: string
}

export type RegisterPayload = {
  username: string
  email: string
  password: string
  interfaceLocale: InterfaceLocale
}

export type SessionResponse = {
  token: string
  expires_in: number
  session: {
    id: number
    expiresAt: string
  }
}

export type UserPreferences = {
  interfaceLocale: string
  preferredAudioLocale: string | null
  preferredSubtitleLocale: string | null
  adultContentEnabled?: boolean
  subtitlesEnabled: boolean
}

export type AuthUser = {
  id: number
  email: string
  roles: string[]
  preferences: UserPreferences
  createdAt: string | null
}

export type UpdatePreferencesPayload = {
  interfaceLocale?: InterfaceLocale
  preferredAudioLocale?: string | null
  preferredSubtitleLocale?: string | null
  adultContentEnabled?: boolean
  subtitlesEnabled?: boolean
}

export type RegisterResponse = {
  code: 'REGISTRATION_PENDING_VERIFICATION'
  message: string
}

export type ResendVerificationResponse = {
  code: 'VERIFICATION_RESEND_REQUESTED'
  message: string
}
