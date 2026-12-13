/** Edita nombres y apariencia de una etiqueta antes de enviar sus traducciones. */
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { supportedLocales } from '../../../i18n/locales'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import { ApiError } from '../../../shared/api/ApiError'
import Button from '../../../shared/components/Button'
import TranslationEditor from '../../../shared/components/TranslationEditor'
import type { TranslationDrafts } from '../../../shared/components/TranslationEditor'
import { useAuth } from '../../auth/hooks/useAuth'
import { saveAdminTag } from '../api/tagsAdminApi'
import type { AdminTag } from '../api/tagsAdminApi'
import TagBadge from './TagBadge'

export default function TagEditor({
  tag,
  disabled,
  onBusy,
  onDirty,
  onSaved,
  onCancel,
  onDelete,
}: {
  tag: AdminTag | null
  disabled: boolean
  onBusy: (value: boolean) => void
  onDirty: (value: boolean) => void
  onSaved: (id: number, signal: AbortSignal) => Promise<void>
  onCancel: () => void
  onDelete: () => void
}) {
  const { locale, t } = useI18n()
  const { privateRequest } = useAuth()
  const [drafts, setDrafts] = useState<TranslationDrafts>(() =>
    Object.fromEntries(
      Object.entries(tag?.names ?? {}).map(([language, name]) => [
        language,
        { name, description: '' },
      ]),
    ),
  )
  const [original] = useState(drafts)
  const [busy, setBusy] = useState(false)
  const [refreshPending, setRefreshPending] = useState(false)
  const [error, setError] = useState<TranslationKey | null>(null)
  const savedId = useRef(tag?.id ?? null)
  const active = useRef<AbortController | null>(null)
  const dirty = JSON.stringify(drafts) !== JSON.stringify(original)
  useEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])
  useEffect(() => () => active.current?.abort(), [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (active.current || disabled) return
    const rows = Object.entries(drafts)
    const names = rows
      .filter(([, draft]) => draft.name.trim())
      .map(([language, draft]) => ({ locale: language, name: draft.name.trim() }))
    if (
      !refreshPending &&
      (!names.length ||
        rows.some(
          ([language, draft]) =>
            Array.from(draft.name.trim()).length > 100 ||
            (!draft.name.trim() && !!original[language]?.name.trim()),
        ))
    ) {
      setError('admin.tagNameInvalid')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    onBusy(true)
    setError(null)
    let persisted = refreshPending
    try {
      if (!refreshPending) {
        const changed = names.filter((row) => row.name !== original[row.locale]?.name)
        savedId.current = await saveAdminTag(
          privateRequest,
          savedId.current,
          changed,
          locale,
          controller.signal,
        )
        persisted = true
      }
      if (!controller.signal.aborted) await onSaved(savedId.current!, controller.signal)
    } catch (caught) {
      if (controller.signal.aborted) return
      const api = caught instanceof ApiError ? caught : null
      setRefreshPending(persisted)
      setError(
        persisted
          ? 'admin.tagRefreshFailed'
          : api?.status === 409
            ? 'admin.tagConflict'
            : api?.status === 403
              ? 'auth.forbidden'
              : api?.status === 404
                ? 'admin.tagNotFound'
                : 'admin.tagSaveFailed',
      )
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      onBusy(false)
      if (active.current === controller) active.current = null
    }
  }
  const blocked = disabled || busy
  return (
    <section
      aria-label={t(tag ? 'admin.tagEdit' : 'admin.tagNew')}
      className="min-w-0 rounded-xl border border-streamix-border bg-streamix-panel p-4 sm:p-5"
    >
      <h2 className="text-lg font-semibold">{t(tag ? 'admin.tagEdit' : 'admin.tagNew')}</h2>
      <p className="mb-5 mt-1 text-xs text-streamix-muted">
        {t(tag ? 'admin.tagEditHelp' : 'admin.tagNewHelp')}
      </p>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-rose-400 p-3 text-sm text-rose-300"
        >
          {t(error)}
        </p>
      )}
      <form onSubmit={submit} className="space-y-5">
        <div className="border-y border-streamix-border py-4">
          <h3 className="mb-3 text-sm font-semibold">{t('admin.seriesGeneralInformation')}</h3>
          {tag ? (
            <dl className="space-y-2 text-xs">
              <div>
                <dt className="text-streamix-muted">{t('admin.tagCode')}</dt>
                <dd className="mt-1 break-all rounded-lg border border-streamix-border bg-streamix-background p-2">
                  {tag.code}
                </dd>
              </div>
              {supportedLocales.map(
                (language) =>
                  tag.slugs[language.code] && (
                    <div key={language.code}>
                      <dt className="text-streamix-muted">
                        {t('admin.tagSlug')} · {language.label}
                      </dt>
                      <dd className="mt-1 break-all">{tag.slugs[language.code]}</dd>
                    </div>
                  ),
              )}
            </dl>
          ) : (
            <p className="text-sm text-streamix-muted">{t('admin.tagAutomatic')}</p>
          )}
          {tag && <p className="mt-3 text-xs text-streamix-muted">{t('admin.tagReadOnly')}</p>}
        </div>
        <TranslationEditor
          value={drafts}
          onChange={(language, draft) =>
            setDrafts((previous) => ({ ...previous, [language]: draft }))
          }
          initialLocale={locale}
          disabled={blocked || refreshPending}
          help={t('admin.tagTranslationHelp')}
          hideDescription
          nameLabel={t('admin.tagName')}
          descriptionLabel=""
          nameLimit={100}
          descriptionLimit={0}
        />
        <section>
          <h3 className="text-sm font-semibold">{t('admin.tagPreview')}</h3>
          <p className="mb-3 mt-1 text-xs text-streamix-muted">{t('admin.tagPreviewHelp')}</p>
          <div className="grid min-w-0 grid-cols-2 gap-2">
            {supportedLocales.map((language) => (
              <div
                key={language.code}
                className="min-w-0 rounded-lg border border-streamix-border bg-streamix-background p-3"
              >
                <p className="mb-2 text-xs text-streamix-muted">{language.label}</p>
                {drafts[language.code]?.name.trim() ? (
                  <TagBadge slug={tag?.code ?? ''} name={drafts[language.code].name.trim()} />
                ) : (
                  <span className="text-xs text-streamix-muted">{t('admin.translationEmpty')}</span>
                )}
              </div>
            ))}
          </div>
        </section>
        <div className="flex flex-wrap justify-end gap-2 border-t border-streamix-border pt-4">
          {tag && (
            <Button
              size="sm"
              variant="secondary"
              className="mr-auto !text-xs text-rose-300"
              disabled={blocked}
              onClick={onDelete}
            >
              {t('admin.tagDelete')}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            className="!text-xs"
            disabled={blocked}
            onClick={onCancel}
          >
            {t('admin.seriesCancel')}
          </Button>
          <Button
            type="submit"
            size="sm"
            className="!text-xs"
            disabled={blocked || (!dirty && !refreshPending)}
          >
            {t(
              busy
                ? 'admin.savingContent'
                : refreshPending
                  ? 'admin.retry'
                  : tag
                    ? 'admin.seriesSave'
                    : 'admin.tagCreate',
            )}
          </Button>
        </div>
      </form>
    </section>
  )
}
