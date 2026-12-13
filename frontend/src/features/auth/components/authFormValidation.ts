/** Aplica las reglas de los formularios de acceso y registro sin transformar las contraseñas. */
import type { TranslationKey } from '../../../i18n/resources'

export type AuthField = 'username' | 'email' | 'password' | 'confirmPassword' | 'acceptTerms'

export type AuthFieldErrors = Partial<Record<AuthField, TranslationKey>>

function readText(data: FormData, name: string): string {
  const value = data.get(name)
  return typeof value === 'string' ? value : ''
}

function validateEmail(form: HTMLFormElement, data: FormData): TranslationKey | undefined {
  const email = readText(data, 'email').trim()

  if (!email) return 'auth.emailRequired'

  const input = form.elements.namedItem('email')

  if (
    !(input instanceof HTMLInputElement) ||
    input.validity.typeMismatch ||
    new TextEncoder().encode(email).length > 180
  ) {
    return 'auth.emailInvalid'
  }

  return undefined
}

export function validateLogin(form: HTMLFormElement): AuthFieldErrors {
  const data = new FormData(form)
  const errors: AuthFieldErrors = {}

  const emailError = validateEmail(form, data)
  if (emailError) errors.email = emailError

  if (!readText(data, 'password')) {
    errors.password = 'auth.passwordRequired'
  }

  return errors
}

export function validateRegister(form: HTMLFormElement): AuthFieldErrors {
  const data = new FormData(form)
  const errors = validateLogin(form)

  const username = readText(data, 'username').trim()
  const password = readText(data, 'password')
  const confirmation = readText(data, 'confirmPassword')

  if (!username) {
    errors.username = 'auth.usernameRequired'
  } else if (Array.from(username).length > 100) {
    errors.username = 'auth.usernameInvalid'
  }

  if (
    password &&
    (Array.from(password).length < 8 ||
      new TextEncoder().encode(password).length > 72 ||
      password.includes('\0'))
  ) {
    errors.password = 'auth.passwordInvalid'
  }

  if (!confirmation) {
    errors.confirmPassword = 'auth.confirmationRequired'
  } else if (password !== confirmation) {
    errors.confirmPassword = 'auth.passwordsMismatch'
  }

  if (data.get('acceptTerms') !== 'on') {
    errors.acceptTerms = 'auth.termsRequired'
  }

  return errors
}

export function focusFirstInvalidField(form: HTMLFormElement, errors: AuthFieldErrors) {
  const order: AuthField[] = ['username', 'email', 'password', 'confirmPassword', 'acceptTerms']

  const first = order.find((field) => errors[field])
  if (!first) return

  const element = form.elements.namedItem(first)

  if (element instanceof HTMLElement) {
    element.focus()
  }
}
