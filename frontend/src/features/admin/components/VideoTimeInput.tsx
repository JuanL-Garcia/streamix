/** Convierte la entrada de tiempo del usuario al formato que utiliza el formulario. */
import { useId } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
export default function VideoTimeInput({
  label,
  value,
  error,
  disabled,
  onChange,
}: {
  label: string
  value: string
  error?: TranslationKey | null
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const id = useId()
  const { t } = useI18n()
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-xs text-streamix-muted">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          inputMode="text"
          placeholder="00:00:00"
          maxLength={14}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? id + '-error' : undefined}
          onChange={(event) => onChange(event.currentTarget.value)}
          className="min-h-10 w-full min-w-0 rounded-lg border border-streamix-border bg-streamix-background px-3 pr-8 text-sm tabular-nums outline-none focus:border-streamix-accent focus:ring-1 focus:ring-streamix-accent/40"
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="pointer-events-none absolute right-2 top-3 size-4 text-streamix-muted"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 6v6l4 2" />
        </svg>
      </div>
      {error && (
        <p id={id + '-error'} className="mt-1 text-xs text-rose-300">
          {t(error)}
        </p>
      )}
    </div>
  )
}
