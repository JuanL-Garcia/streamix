/** Centraliza las comprobaciones de rol que utiliza la navegación de la interfaz. */
import type { AuthUser } from '../types/auth.types'

export function isAdministrator(user: AuthUser): boolean {
  return user.roles.some((role) => role === 'ROLE_ADMIN' || role === 'ROLE_SUPER_USER')
}

export function getHomePath(user: AuthUser): '/' | '/admin' {
  return isAdministrator(user) ? '/admin' : '/'
}
