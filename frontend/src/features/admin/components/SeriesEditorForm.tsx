/** Reúne los datos y traducciones de una serie y comunica los cambios al flujo de guardado. */
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import TranslationEditor from '../../../shared/components/TranslationEditor'
import type { TranslationDrafts } from '../../../shared/components/TranslationEditor'
import type { TranslationKey } from '../../../i18n/resources'
import Button from '../../../shared/components/Button'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../../auth/hooks/useAuth'
import PosterUploadField from './PosterUploadField'
import SeasonIcon from './SeasonIcon'
import TagMultiSelect from './TagMultiSelect'
import { listTagOptions } from '../api/seriesApi'
import type { TagOption } from '../api/seriesApi'

export type SeriesEditorValues = {
  title: string
  description: string
  poster: string
  ageRating: number
  isPublished: boolean
  translations?: { locale: string; title: string; description: string }[]
  tags?: string[]
}

type Props = {
  mode: 'create' | 'edit'
  contentLocale: string
  initialValues: SeriesEditorValues
  saveDisabled?: boolean
  disabled?: boolean
  saving?: boolean
  fieldErrors?: Partial<Record<'title' | 'description' | 'poster', string>>
  onSave: (
    values: SeriesEditorValues,
    file: File | null,
  ) => void | SeriesEditorValues | Promise<void | SeriesEditorValues>
}

export const editorControlClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-streamix-border ' +
  'bg-streamix-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-streamix-accent'

export default function SeriesEditorForm({
  mode,
  contentLocale,
  initialValues,
  saveDisabled = false,
  disabled = false,
  saving = false,
  fieldErrors = {},
  onSave,
}: Props) {
  const { locale, t } = useI18n()
  const { privateRequest } = useAuth()
  const [values, setValues] = useState(initialValues)
  const [drafts, setDrafts] = useState<TranslationDrafts>(() =>
    initialValues.translations
      ? Object.fromEntries(
          initialValues.translations.map((row) => [
            row.locale,
            { name: row.title, description: row.description },
          ]),
        )
      : initialValues.title || initialValues.description
        ? { [contentLocale]: { name: initialValues.title, description: initialValues.description } }
        : {},
  )
  const [originalDrafts, setOriginalDrafts] = useState(drafts)
  const [validationError, setValidationError] = useState<TranslationKey | null>(null)
  const [posterFile, setPosterFile] = useState<File | null>(null)
  const [posterInvalid, setPosterInvalid] = useState(false)
  const [tagsChanged, setTagsChanged] = useState(mode === 'create')
  const [tagResult, setTagResult] = useState<{
    locale: string
    items: TagOption[]
    error: boolean
  } | null>(null)
  const blocked = disabled || saving

  useEffect(() => {
    const controller = new AbortController()
    listTagOptions(privateRequest, locale, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setTagResult({ locale, items, error: false })
      },
      () => {
        if (!controller.signal.aborted) setTagResult({ locale, items: [], error: true })
      },
    )
    return () => controller.abort()
  }, [privateRequest, locale])

  function update<K extends keyof SeriesEditorValues>(key: K, value: SeriesEditorValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (blocked || saveDisabled || posterInvalid) return
    const rows = Object.entries(drafts)
    const translations = rows
      .filter(([, draft]) => draft.name.trim())
      .map(([language, draft]) => ({
        locale: language,
        title: draft.name.trim(),
        description: draft.description,
      }))
    const invalid = rows.some(([language, draft]) => {
      const length = Array.from(draft.name.trim()).length
      return (
        (length > 0 && length < 3) ||
        length > 255 ||
        Array.from(draft.description).length > 2000 ||
        (!length && (!!draft.description.trim() || !!originalDrafts[language]?.name.trim()))
      )
    })
    if (invalid || (mode === 'create' && translations.length === 0)) {
      setValidationError('admin.seriesTranslationsInvalid')
      return
    }
    setValidationError(null)
    const primary = translations.find((row) => row.locale === contentLocale) ?? translations[0]
    const changed = translations.filter((row) => {
      const previous = originalDrafts[row.locale]
      return !previous || previous.name !== row.title || previous.description !== row.description
    })
    const saved = await onSave(
      {
        ...values,
        title: primary?.title ?? values.title.trim(),
        description: primary?.description ?? values.description,
        translations: changed,
        tags: tagsChanged ? values.tags : undefined,
      },
      posterFile,
    )
    if (saved) {
      setValues((previous) => ({ ...saved, tags: saved.tags ?? previous.tags }))
      setOriginalDrafts(structuredClone(drafts))
      setTagsChanged(false)
      setPosterFile(null)
    }
  }

  return (
    <form onSubmit={submit} className="contents" aria-label={t('admin.seriesGeneralInformation')}>
      <fieldset
        disabled={blocked}
        className="order-1 min-w-0 space-y-4 xl:col-start-1 xl:row-span-2 xl:row-start-1"
      >
        <legend className="sr-only">{t('admin.seriesGeneralInformation')}</legend>
        {validationError && (
          <p role="alert" className="rounded-xl border border-rose-400 p-3 text-sm text-rose-300">
            {t(validationError)}
          </p>
        )}
        <TranslationEditor
          value={drafts}
          onChange={(language, draft) =>
            setDrafts((previous) => ({ ...previous, [language]: draft }))
          }
          initialLocale={contentLocale}
          disabled={blocked}
          help={t('admin.seriesTranslationsHelp')}
          nameLabel={t('admin.seriesTitleLabel')}
          descriptionLabel={t('admin.seriesDescriptionLabel')}
          headingLevel={2}
          nameMinLength={3}
          nameLimit={255}
          descriptionLimit={2000}
          errors={{ name: fieldErrors.title, description: fieldErrors.description }}
        />
        <section className="min-w-0 rounded-xl border border-streamix-border bg-streamix-panel p-4 sm:p-5">
          <div className="mb-4 flex items-start gap-3">
            <svg
              aria-hidden="true"
              className="size-6 shrink-0 text-streamix-accent"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            >
              <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6" />
            </svg>
            <div className="min-w-0">
              <h2 className="font-semibold">{t('admin.seriesClassificationHeading')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-streamix-muted">
                {t('admin.seriesClassificationHelp')}
              </p>
            </div>
          </div>
          <div className="grid min-w-0 items-start gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-sm">
                <span className="mb-2 block">{t('admin.ageFilter')}</span>
                <select
                  name="ageRating"
                  value={values.ageRating}
                  onChange={(event) => update('ageRating', Number(event.currentTarget.value))}
                  className={editorControlClass}
                >
                  <option value={0}>G</option>
                  <option value={7}>PG</option>
                  <option value={13}>PG-13</option>
                  <option value={17}>R</option>
                  <option value={18}>NC-17</option>
                </select>
              </label>
              <p className="mt-2 text-xs leading-relaxed text-streamix-muted">
                {t('admin.seriesAgeVisualHelp')}
              </p>
            </div>
            <div className="min-w-0">
              <TagMultiSelect
                defaultValue={initialValues.tags ?? []}
                value={values.tags ?? []}
                onChange={(tags) => {
                  update('tags', tags)
                  setTagsChanged(true)
                }}
                options={tagResult?.locale === locale ? tagResult.items : []}
                loading={tagResult?.locale !== locale}
                error={tagResult?.locale === locale && tagResult.error}
                disabled={blocked}
                showSelected
              />
              <p className="mt-2 text-xs leading-relaxed text-streamix-muted">
                {t('admin.seriesTagsVisualHelp')}
              </p>
            </div>
          </div>
        </section>
        <section className="min-w-0 rounded-xl border border-streamix-border bg-streamix-panel p-4 sm:p-5">
          <div className="mb-4 flex items-start gap-3">
            <SeasonIcon name="publication" />
            <div>
              <h2 className="font-semibold">{t('admin.seasonPublicationHeading')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-streamix-muted">
                {t('admin.seriesPublicationVisualHelp')}
              </p>
            </div>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <span className="relative block h-7 w-12 shrink-0">
              <input
                type="checkbox"
                role="switch"
                name="isPublished"
                checked={values.isPublished}
                onChange={(event) => update('isPublished', event.currentTarget.checked)}
                className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
              />
              <span
                aria-hidden="true"
                className="relative block h-7 w-12 rounded-full border border-streamix-border
                bg-streamix-background after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5
                after:rounded-full after:bg-white peer-checked:bg-streamix-primary peer-checked:after:translate-x-5
                peer-focus-visible:outline-2 peer-focus-visible:outline-streamix-accent"
              />
            </span>
            {t('admin.seriesPublicationLabel')}
          </label>
        </section>
      </fieldset>
      <section className="order-2 min-w-0 rounded-xl border border-streamix-border bg-streamix-panel p-4 sm:p-5 xl:col-start-2 xl:row-start-1">
        <div className="mb-4 flex items-start gap-3">
          <SeasonIcon name="poster" />
          <div>
            <h2 className="font-semibold">{t('admin.seriesPosterHeading')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-streamix-muted">
              {t('admin.seriesPosterVisualHelp')}
            </p>
          </div>
        </div>
        <PosterUploadField
          file={posterFile}
          currentUrl={values.poster || null}
          disabled={blocked}
          onChange={setPosterFile}
          onValidityChange={setPosterInvalid}
          error={fieldErrors.poster}
          seriesLayout
        />
      </section>
      <div className="order-4 flex flex-wrap justify-end gap-2 rounded-xl border border-streamix-border bg-streamix-panel p-3 sm:p-4 xl:col-span-2 xl:row-start-3">
        <Button type="submit" size="sm" disabled={blocked || saveDisabled || posterInvalid}>
          {t(
            saving
              ? 'admin.savingContent'
              : mode === 'create'
                ? 'admin.seriesCreate'
                : 'admin.seriesSave',
          )}
        </Button>
      </div>
    </form>
  )
}
