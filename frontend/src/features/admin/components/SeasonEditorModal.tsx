import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import { supportedLocales } from '../../../i18n/locales'
import { useAuth } from '../../auth/hooks/useAuth'
import { ApiError } from '../../../shared/api/ApiError'
import type { TranslationKey } from '../../../i18n/resources'
import Button from '../../../shared/components/Button'
import TranslationEditor from '../../../shared/components/TranslationEditor'
import type { TranslationDrafts } from '../../../shared/components/TranslationEditor'
import ContentModal from './ContentModal'
import PosterUploadField from './PosterUploadField'
import SeasonIcon from './SeasonIcon'
import { saveSeason, uploadSeasonPoster, readSeasonTranslation } from '../api/seriesWorkspaceApi'
import type { SeasonItem, SeasonValues } from '../api/seriesWorkspaceApi'

type Props = {
  seriesId: number
  seriesTitle?: string
  seriesPoster?: string
  registeredSeasons?: SeasonItem[]
  season: SeasonItem | null
  nextNumber: number
  locale: string
  onPersist: (item: SeasonItem) => void
  onClose: () => void
  onSaved: () => void
}
const card = 'min-w-0 rounded-xl border border-streamix-border bg-streamix-background/25 p-4'
function snapshot(values: SeasonValues, drafts: TranslationDrafts, poster: string | null) {
  return JSON.stringify({ number: values.seasonNumber, published: values.isPublished, drafts: Object.fromEntries(Object.entries(drafts).filter(([, draft]) => draft.name || draft.description).sort(([a], [b]) => a.localeCompare(b))), poster })
}
export default function SeasonEditorModal({ seriesId, seriesTitle, seriesPoster, registeredSeasons = [],
  season, nextNumber, locale, onPersist, onClose, onSaved }: Props) {
  const { t } = useI18n()
  const { privateRequest } = useAuth()
  const id = useId()
  const [values, setValues] = useState<SeasonValues>({
    name: '', description: '', seasonNumber: season?.seasonNumber ?? nextNumber,
    isPublished: season?.isPublished ?? false,
  })
  const [drafts, setDrafts] = useState<TranslationDrafts>({})
  const baselineDrafts = useRef<TranslationDrafts>({})
  const [loading, setLoading] = useState(!!season)
  const [loadFailed, setLoadFailed] = useState(false)
  const saved = useRef<SeasonItem | null>(season)
  const [poster, setPoster] = useState<File | null>(null)
  const [currentPoster, setCurrentPoster] = useState(season?.poster ?? null)
  const [invalidPoster, setInvalidPoster] = useState(false)
  const [busy, setBusy] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [partial, setPartial] = useState(false)
  const active = useRef<AbortController | null>(null)
  const [baseline, setBaseline] = useState(() => snapshot(values, {}, season?.poster ?? null))
  const [persistedId, setPersistedId] = useState(season?.id ?? null)
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (!season) return
    const controller = new AbortController()
    void Promise.all(supportedLocales.map(async item => {
      const row = await readSeasonTranslation(privateRequest, season.id, seriesId, item.code, controller.signal)
      // Nunca convertir el fallback de otro idioma en una traducción editable.
      return [item.code, row.resolvedLocale === item.code
        ? { name: row.name ?? '', description: row.description ?? '' }
        : { name: '', description: '' }] as const
    })).then(rows => {
      if (controller.signal.aborted) return
      const loaded = Object.fromEntries(rows)
      baselineDrafts.current = loaded
      setBaseline(snapshot({ name: '', description: '', seasonNumber: season.seasonNumber,
        isPublished: season.isPublished }, loaded, season.poster))
      setDrafts(loaded)
      setLoading(false)
    }).catch(() => {
      if (!controller.signal.aborted) { setLoadFailed(true); setLoading(false) }
    })
    return () => controller.abort()
  }, [privateRequest, season, seriesId])

  const dirty = poster !== null || snapshot(values, drafts, currentPoster) !== baseline
  const disabled = busy || loading || loadFailed
  const duplicate = registeredSeasons.some(item => item.id !== persistedId && item.seasonNumber === values.seasonNumber)
  function requestClose() {
    if (busy) return
    if (dirty) setDiscard(true)
    else onClose()
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (active.current || invalidPoster || disabled) return
    const rows = Object.entries(drafts)
    const translations = rows.filter(([, draft]) => draft.name.trim()).map(([language, draft]) => ({
      locale: language, name: draft.name.trim(), description: draft.description,
    }))
    const incomplete = rows.some(([language, draft]) =>
      (!draft.name.trim() && (!!draft.description.trim() || !!baselineDrafts.current[language]?.name.trim())) ||
      Array.from(draft.name).length > 120 || Array.from(draft.description).length > 2000)
    if (duplicate || !Number.isInteger(values.seasonNumber) || values.seasonNumber < 1 || values.seasonNumber > 999 ||
      incomplete || (!season && translations.length === 0)) {
      setErrorKey(duplicate ? 'admin.seasonDuplicate' : 'admin.seasonInvalid')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setErrorKey(null)
    let metadataSaved = false
    try {
      // PATCH fusiona traducciones: idiomas no configurados o no editados quedan intactos.
      const changed = translations.filter(row => {
        const previous = baselineDrafts.current[row.locale]
        return !previous || previous.name !== row.name || previous.description !== row.description
      })
      saved.current = await saveSeason(privateRequest, saved.current?.id ?? null, seriesId, locale, {
        ...values, translations: changed,
        ...(currentPoster === null && saved.current?.poster ? { poster: null } : {}),
      }, controller.signal)
      metadataSaved = true
      if (controller.signal.aborted) return
      baselineDrafts.current = structuredClone(drafts)
      setBaseline(snapshot(values, drafts, currentPoster))
      setPersistedId(saved.current.id)
      setPartial(true)
      onPersist(saved.current)
      if (poster) {
        const url = await uploadSeasonPoster(privateRequest, saved.current.id, poster, controller.signal)
        saved.current = { ...saved.current, poster: url }
        if (controller.signal.aborted) return
        setCurrentPoster(url)
        setPoster(null)
        onPersist(saved.current)
      }
      onSaved()
      onClose()
    } catch (error) {
      if (controller.signal.aborted) return
      const api = error instanceof ApiError ? error : null
      setErrorKey(api?.code === 'POSTER_INVALID' ? 'admin.posterFileInvalid'
        : metadataSaved ? 'admin.seasonPosterFailed'
          : api?.status === 409 ? 'admin.contentConflict'
            : api?.status === 403 ? 'auth.forbidden' : 'admin.seasonSaveFailed')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (active.current === controller) active.current = null
    }
  }
  const footer = discard ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
    <p className="max-w-md text-sm">{t(partial ? 'admin.seasonPartialDiscard' : 'admin.seasonDiscard')}</p>
    <div className="flex gap-2">
      <Button size="sm" variant="secondary" autoFocus onClick={() => setDiscard(false)}>{t('admin.keepEditing')}</Button>
      <Button size="sm" onClick={onClose}>{t('admin.discardChanges')}</Button>
    </div>
  </div> : <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="flex items-center gap-3 text-xs text-streamix-muted">
      <span aria-hidden="true" className={'size-3 rounded-full ' + (dirty ? 'bg-emerald-500' : 'bg-slate-500')} />
      {t(dirty ? 'admin.videoUnsavedChanges' : 'admin.videoNoChanges')}
    </p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" disabled={busy} onClick={requestClose}>{t('admin.seriesCancel')}</Button>
      <Button type="submit" form={id} size="sm" disabled={disabled || invalidPoster || !dirty}>
        {t(busy ? 'admin.savingContent' : season ? 'admin.saveSeason' : 'admin.seasonCreate')}
      </Button>
    </div>
  </div>
  return <ContentModal title={t(season ? 'admin.editSeason' : 'admin.newSeason')} wide seasonLayout
    busy={busy} locked={discard} onClose={requestClose} footer={footer}
    leading={seriesPoster ? <img src={seriesPoster} alt="" className="h-16 w-24 shrink-0 rounded-lg object-cover sm:h-24 sm:w-36" />
      : <div aria-hidden="true" className="grid h-16 w-20 shrink-0 place-items-center rounded-lg border border-streamix-border bg-streamix-panel-soft text-3xl text-streamix-accent sm:h-24 sm:w-32">▷</div>}
    header={<div className="mt-1"><p className="break-words font-semibold">{seriesTitle || t('admin.seriesUntitled')}</p>
      <p className="mt-1 text-sm text-streamix-muted">{t(season ? 'admin.seasonEditContext' : 'admin.seasonContext')}</p></div>}>
    {loading && <p role="status" className="mb-4 text-streamix-muted">{t('admin.seasonsLoading')}</p>}
    {loadFailed && <p role="alert" className="mb-4 text-rose-300">{t('admin.seasonLoadTranslationsFailed')}</p>}
    {errorKey && <p role="alert" className="mb-4 rounded-lg border border-rose-400 p-3 text-sm text-rose-300">{t(errorKey)}</p>}
    <form id={id} onSubmit={submit} className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <fieldset disabled={disabled} className={card}>
        <legend className="sr-only">{t('admin.seasonDetails')}</legend>
        <h3 className="mb-4 flex items-center gap-3 font-semibold"><SeasonIcon name="information" />{t('admin.seasonDetails')}</h3>
        <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,.8fr)]">
          <div><label htmlFor={id + '-number'} className="mb-2 block text-sm">{t('admin.seasonNumber')}</label>
            <div className="flex overflow-hidden rounded-xl border border-streamix-border bg-streamix-background">
              <button type="button" aria-label={t('admin.seasonDecrease')} disabled={disabled || values.seasonNumber <= 1}
                onClick={() => setValues(previous => ({ ...previous, seasonNumber: Math.max(1, (previous.seasonNumber || 1) - 1) }))}
                className="min-h-12 w-12 shrink-0 border-r border-streamix-border bg-streamix-primary/10 !text-2xl disabled:opacity-30">−</button>
              <input id={id + '-number'} type="number" required min={1} max={999} step={1}
                value={Number.isFinite(values.seasonNumber) ? values.seasonNumber : ''}
                onChange={event => { const number = event.currentTarget.valueAsNumber; setValues(previous => ({ ...previous, seasonNumber: number })) }}
                aria-invalid={duplicate || undefined} className="min-w-0 flex-1 bg-transparent text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
              <button type="button" aria-label={t('admin.seasonIncrease')} disabled={disabled || values.seasonNumber >= 999}
                onClick={() => setValues(previous => ({ ...previous, seasonNumber: Math.min(999, (previous.seasonNumber || 0) + 1) }))}
                className="min-h-12 w-12 shrink-0 border-l border-streamix-border bg-streamix-primary/10 !text-2xl disabled:opacity-30">+</button>
            </div>
          </div>
          <p className="rounded-xl border border-streamix-border p-3 text-xs leading-relaxed text-streamix-muted">{t('admin.seasonNumberHelp')}</p>
        </div>
        {duplicate && <p role="alert" className="mt-2 text-sm text-rose-300">{t('admin.seasonDuplicate')}</p>}
      </fieldset>
      <div className="lg:col-start-1 lg:row-start-2">
        <TranslationEditor value={drafts} onChange={(language, draft) => setDrafts(previous => ({ ...previous, [language]: draft }))}
          initialLocale={locale} disabled={disabled} nameLabel={t('admin.seasonName')}
          descriptionLabel={t('admin.seriesDescriptionLabel')} nameLimit={120} descriptionLimit={2000} />
      </div>
      <section className={card + ' lg:col-start-2 lg:row-span-3 lg:row-start-1'}>
        <h3 className="mb-2 flex items-center gap-3 font-semibold"><SeasonIcon name="poster" />{t('admin.seasonPoster')}</h3>
        <p className="mb-4 text-xs leading-relaxed text-streamix-muted">{t('admin.seasonPosterHelp')}</p>
        <PosterUploadField file={poster} currentUrl={currentPoster} disabled={disabled}
          onChange={setPoster} onValidityChange={setInvalidPoster} label={t('admin.seasonPoster')}
          seasonNumber={values.seasonNumber} onRemove={() => { setPoster(null); setCurrentPoster(null) }} />
      </section>
      <fieldset disabled={disabled} className={card + ' lg:col-start-1 lg:row-start-3'}>
        <legend className="sr-only">{t('admin.seasonPublicationHeading')}</legend>
        <h3 className="mb-1 flex items-center gap-3 font-semibold"><SeasonIcon name="publication" />{t('admin.seasonPublicationHeading')}</h3>
        <p className="mb-4 text-sm text-streamix-muted">{t('admin.seasonPublicationHelp')}</p>
        <label className="flex cursor-pointer items-start gap-4">
          <span className="relative mt-1 block h-7 w-12 shrink-0"><input type="checkbox" role="switch" checked={values.isPublished}
            aria-label={t('admin.seasonPublication')}
            onChange={event => { const checked = event.currentTarget.checked; setValues(previous => ({ ...previous, isPublished: checked })) }}
            className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
          <span aria-hidden="true" className="relative block h-7 w-12 rounded-full bg-slate-600 after:absolute after:left-1 after:top-1 after:size-5 after:rounded-full after:bg-white peer-checked:bg-streamix-primary peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-streamix-accent" /></span>
          <span className="min-w-0 text-sm"><span className="block font-semibold">{t('admin.seasonPublication')}</span>
            <span className="mt-1 block text-xs leading-relaxed text-streamix-muted">{t('admin.seasonPublicationNote')}</span></span>
        </label>
      </fieldset>
    </form>
  </ContentModal>
}
