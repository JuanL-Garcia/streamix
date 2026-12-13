/** Define el idioma activo y el acceso tipado a las traducciones de la interfaz. */
import { createContext } from 'react'
import type { InterfaceLocale } from './locales'
import type { TranslationKey } from './resources'

export type I18nContextValue = {
  locale: InterfaceLocale
  setLocale: (locale: InterfaceLocale) => void
  t: (key: TranslationKey) => string
  formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
}

export const I18nContext = createContext<I18nContextValue | null>(null)
