/** Mantiene el texto de búsqueda del formulario y permite enviarlo desde el teclado. */
import { useId } from 'react'
import { useI18n } from '../../../i18n/useI18n'

type SeriesSearchProps = {
  formId: string
  defaultValue: string
  placeholder?: string
}

export default function SeriesSearch({ formId, defaultValue, placeholder }: SeriesSearchProps) {
  const id = useId()
  const { t } = useI18n()

  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="sr-only">
        {t('admin.seriesSearch')}
      </label>

      <input
        id={id}
        form={formId}
        type="search"
        name="search"
        maxLength={200}
        defaultValue={defaultValue}
        placeholder={placeholder ?? t('admin.seriesSearchPlaceholder')}
        className="min-h-11 w-full min-w-0 rounded-xl
          border border-streamix-border bg-streamix-background
          py-2 pl-3 pr-14 text-sm
          focus-visible:outline-2
          focus-visible:outline-streamix-accent"
      />

      <button
        type="submit"
        form={formId}
        aria-label={t('admin.searchSubmit')}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center
          rounded-r-xl text-streamix-accent hover:bg-streamix-primary/10
          focus-visible:outline-2 focus-visible:outline-streamix-accent"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      </button>
    </div>
  )
}
