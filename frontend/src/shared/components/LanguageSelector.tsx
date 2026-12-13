/** Actualiza el idioma de la interfaz y utiliza el mismo control en todas las pantallas. */
import { useId } from 'react'
import { supportedLocales, resolveInterfaceLocale } from '../../i18n/locales'
import type { InterfaceLocale } from '../../i18n/locales'
import { useI18n } from '../../i18n/useI18n'

type LanguageSelectorProps = {
  disabled?: boolean
  onLocaleChange?: (locale: InterfaceLocale) => void
}

export default function LanguageSelector({
  onLocaleChange,
  disabled = false,
}: LanguageSelectorProps) {
  const id = useId()
  const { locale, setLocale, t } = useI18n()

  return (
    <div className="flex justify-end">
      <label className="sr-only" htmlFor={id}>
        {t('common.language')}
      </label>

      <select
        id={id}
        disabled={disabled}
        value={locale}
        onChange={(event) => {
          const selected = resolveInterfaceLocale(event.target.value)

          if (!selected) return

          setLocale(selected)
          onLocaleChange?.(selected)
        }}
        className="disabled:cursor-not-allowed disabled:opacity-60 ui-interactive min-h-11 rounded-lg border border-streamix-border bg-streamix-panel px-3 text-sm text-streamix-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-streamix-accent"
      >
        {supportedLocales.map((language) => (
          <option key={language.code} value={language.code}>
            {language.label}
          </option>
        ))}
      </select>
    </div>
  )
}
