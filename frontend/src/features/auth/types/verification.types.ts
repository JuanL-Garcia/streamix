/** Describe el contexto temporal que permite reenviar la verificación de una cuenta. */
export type PendingVerification = {
  status: 'unverified'
  username: string
  maskedEmail: string
  contextToken: string
  expiresAt: number
}
