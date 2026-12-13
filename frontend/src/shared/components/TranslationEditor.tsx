/** Edita las traducciones por idioma conservando los valores de cada pestaña. */
import { useId, useState } from 'react'
import { supportedLocales } from '../../i18n/locales'
import { useI18n } from '../../i18n/useI18n'

export type TranslationDraft = { name: string; description: string }
export type TranslationDrafts = Record<string, TranslationDraft>
type Props = {
  value: TranslationDrafts
  onChange: (locale: string, draft: TranslationDraft) => void
  initialLocale: string
  disabled?: boolean
  help?: string
  nameLabel: string
  descriptionLabel: string
  hideDescription?: boolean
  headingLevel?: 2 | 3
  nameMinLength?: number
  errors?: { name?: string; description?: string }
  nameLimit: number
  descriptionLimit: number
}
export default function TranslationEditor({
  value,
  onChange,
  initialLocale,
  disabled,
  help,
  nameLabel,
  descriptionLabel,
  nameLimit,
  descriptionLimit,
  nameMinLength = 1,
  errors,
  headingLevel = 3,
  hideDescription = false,
}: Props) {
  const { t } = useI18n()
  const id = useId()
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const [active, setActive] = useState(
    supportedLocales.some((item) => item.code === initialLocale)
      ? initialLocale
      : supportedLocales[0].code,
  )
  const draft = value[active] ?? { name: '', description: '' }
  return (
    <section className="rounded-xl border border-streamix-border bg-streamix-background/25 p-4">
      <Heading className="flex items-center gap-3 font-semibold">
        <svg
          aria-hidden="true"
          className="size-6 shrink-0 text-streamix-accent"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18M5 6h14M5 18h14" />
        </svg>
        {t('admin.seasonLanguages')}
      </Heading>
      <p className="mb-4 mt-1 text-sm text-streamix-muted">
        {help ?? t('admin.seasonLanguagesHelp')}
      </p>
      <div
        role="tablist"
        aria-label={t('admin.seasonLanguages')}
        className="mb-4 flex overflow-x-auto border-b border-streamix-border"
      >
        {supportedLocales.map((item, index) => {
          const text = value[item.code]
          const complete = Array.from(text?.name.trim() ?? '').length >= nameMinLength
          const status = complete
            ? 'admin.translationComplete'
            : text?.name || text?.description.trim()
              ? 'admin.translationIncomplete'
              : 'admin.translationEmpty'
          return (
            <button
              key={item.code}
              type="button"
              role="tab"
              id={id + item.code}
              aria-controls={id + '-panel'}
              aria-selected={active === item.code}
              tabIndex={active === item.code ? 0 : -1}
              disabled={disabled}
              onClick={() => setActive(item.code)}
              onKeyDown={(event) => {
                const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
                if (!offset && event.key !== 'Home' && event.key !== 'End') return
                event.preventDefault()
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? supportedLocales.length - 1
                      : (index + offset + supportedLocales.length) % supportedLocales.length
                setActive(supportedLocales[next].code)
                document.getElementById(id + supportedLocales[next].code)?.focus()
              }}
              className={
                'flex min-h-12 shrink-0 items-center gap-3 rounded-t-lg border-b-2 px-4 !text-sm focus-visible:outline-2 focus-visible:outline-streamix-accent ' +
                (active === item.code
                  ? 'border-streamix-accent bg-streamix-primary/15 text-streamix-accent'
                  : 'border-transparent text-streamix-muted')
              }
            >
              {item.label}
              <span
                title={t(status)}
                aria-label={t(status)}
                className={complete ? 'text-emerald-400' : 'text-amber-400'}
              >
                {complete ? '●' : '○'}
              </span>
            </button>
          )
        })}
      </div>
      <div role="tabpanel" id={id + '-panel'} aria-labelledby={id + active} className="space-y-4">
        <div>
          <label htmlFor={id + '-name'} className="mb-2 block text-sm">
            {nameLabel}
          </label>
          <input
            id={id + '-name'}
            disabled={disabled}
            minLength={nameMinLength}
            maxLength={nameLimit}
            aria-invalid={!!errors?.name || undefined}
            aria-describedby={errors?.name ? id + '-name-error' : undefined}
            value={draft.name}
            onChange={(event) => onChange(active, { ...draft, name: event.currentTarget.value })}
            className="min-h-11 w-full rounded-lg border border-streamix-border bg-streamix-background px-3 text-sm focus:border-streamix-accent focus:outline-none"
          />
          {errors?.name && (
            <p id={id + '-name-error'} role="alert" className="mt-1 text-sm text-rose-300">
              {errors.name}
            </p>
          )}
          <p aria-hidden="true" className="mt-1 text-right text-xs text-streamix-muted">
            {Array.from(draft.name).length}/{nameLimit}
          </p>
        </div>
        {!hideDescription && (
          <div>
            <label htmlFor={id + '-description'} className="mb-2 block text-sm">
              {descriptionLabel}
            </label>
            <textarea
              id={id + '-description'}
              disabled={disabled}
              rows={4}
              maxLength={descriptionLimit}
              aria-invalid={!!errors?.description || undefined}
              aria-describedby={errors?.description ? id + '-description-error' : undefined}
              value={draft.description}
              onChange={(event) =>
                onChange(active, { ...draft, description: event.currentTarget.value })
              }
              className="w-full resize-y rounded-lg border border-streamix-border bg-streamix-background p-3 text-sm focus:border-streamix-accent focus:outline-none"
            />
            {errors?.description && (
              <p id={id + '-description-error'} role="alert" className="mt-1 text-sm text-rose-300">
                {errors.description}
              </p>
            )}
            <p aria-hidden="true" className="mt-1 text-right text-xs text-streamix-muted">
              {Array.from(draft.description).length}/{descriptionLimit}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
