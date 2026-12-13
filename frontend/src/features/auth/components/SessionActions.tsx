/** Comparte el selector de idioma y el cierre de sesión en las distintas distribuciones. */
import Button from '../../../shared/components/Button'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../hooks/useAuth'

export default function SessionActions({ stacked = false }: { stacked?: boolean }) {
  const { locale, t } = useI18n()
  const {
    logout,
    isLoggingOut,
    isSavingInterfaceLocale,
    interfaceLocaleErrorKey,
    saveInterfaceLocale,
  } = useAuth()
  return (
    <div className="flex min-w-0 flex-col items-end gap-2">
      <div
        className={
          stacked
            ? 'flex flex-col items-end gap-3'
            : 'flex flex-wrap items-center justify-end gap-3'
        }
      >
        <LanguageSelector
          disabled={isSavingInterfaceLocale || isLoggingOut}
          onLocaleChange={(selected) => {
            void saveInterfaceLocale(selected)
          }}
        />
        <Button variant="secondary" loading={isLoggingOut} onClick={() => void logout()}>
          {t('common.signOut')}
        </Button>
      </div>
      <p role="status" className="max-w-sm text-right text-sm text-streamix-muted">
        {isSavingInterfaceLocale
          ? t('auth.savingInterfaceLocale')
          : interfaceLocaleErrorKey
            ? t(interfaceLocaleErrorKey)
            : ''}
      </p>
      {interfaceLocaleErrorKey && !isSavingInterfaceLocale && (
        <Button
          variant="secondary"
          disabled={isLoggingOut}
          onClick={() => void saveInterfaceLocale(locale)}
        >
          {t('auth.retryInterfaceLocale')}
        </Button>
      )}
    </div>
  )
}
