import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { I18nContext } from './I18nContext'
import {
  defaultLocale,
  getInitialLocale,
  supportedLocales,
} from './locales'
import type { InterfaceLocale } from './locales'
import { resources } from './resources'
import type { TranslationKey } from './resources'

type I18nProviderProps = {
  children: ReactNode
  initialLocale?: InterfaceLocale
}

export default function I18nProvider({
  children,
  initialLocale,
}: I18nProviderProps) {
  const [locale, setLocale] = useState<InterfaceLocale>(
    () => initialLocale ?? getInitialLocale(),
  )

  const configuration = supportedLocales.find(
    (language) => language.code === locale,
  )!

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = configuration.direction

    try {
      localStorage.setItem('streamix.interfaceLocale', locale)
    } catch {
      // La interfaz sigue funcionando sin almacenamiento disponible.
    }
  }, [locale, configuration.direction])

  const t = useCallback(
    (key: TranslationKey): string => {
      if (key.startsWith('legal.')) {
        const name = key.slice(6) as keyof typeof resources.es.legal
        return resources[locale].legal[name] ?? resources[defaultLocale].legal[name] ?? key
      }
      if (key.startsWith('catalog.')) {
        const name = key.slice(8) as keyof typeof resources.es.catalog
        return resources[locale].catalog[name] ?? resources[defaultLocale].catalog[name] ?? key
      }
      if (key.startsWith('account.')) {
        const name = key.slice(8) as keyof typeof resources.es.account
        return resources[locale].account[name] ?? resources[defaultLocale].account[name] ?? key
      }
      if (key.startsWith('common.')) {
        const name = key.slice(7) as keyof typeof resources.es.common

        return (
          resources[locale].common[name] ??
          resources[defaultLocale].common[name] ??
          key
        )
      }

      const name = key.slice(5) as keyof typeof resources.es.auth

      if(key.startsWith('admin')){
        const name = key.slice(6) as keyof typeof resources.es.admin

        return (
          resources[locale].admin[name] ??
          resources[defaultLocale].admin[name] ??
          key
        )
      }

      return (
        resources[locale].auth[name] ??
        resources[defaultLocale].auth[name] ??
        key
      )
    },
    [locale],
  )

  const formatDate = useCallback(
    (
      value: Date | number,
      options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
    ) =>
      new Intl.DateTimeFormat(
        configuration.formatLocale,
        options,
      ).format(value),
    [configuration.formatLocale],
  )

  const formatNumber = useCallback(
    (
      value: number,
      options?: Intl.NumberFormatOptions,
    ) =>
      new Intl.NumberFormat(
        configuration.formatLocale,
        options,
      ).format(value),
    [configuration.formatLocale],
  )

  const contextValue = useMemo(
    () => ({
      locale,
      setLocale,
      t,
      formatDate,
      formatNumber,
    }),
    [locale, t, formatDate, formatNumber],
  )

  return (
    <I18nContext.Provider value={contextValue}>
      {children}
    </I18nContext.Provider>
  )
}
