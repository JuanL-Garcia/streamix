/** Administra pistas disponibles, sus metadatos y la carga de subtítulos externos. */
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../../auth/hooks/useAuth'
import type { TranslationKey } from '../../../i18n/resources'
import type { TrackValues, VideoTrack } from '../api/videoTracksApi'
import { saveVideoTrack, uploadVideoSubtitle, validSubtitleFile } from '../api/videoTracksApi'
import type { useVideoTracks } from '../hooks/useVideoTracks'
import Button from '../../../shared/components/Button'
import VideoEditIcon from './VideoEditIcon'
import SubtitleUploadArea from './SubtitleUploadArea'

type Draft = TrackValues & { id: number | null; base: string }
const control =
  'min-h-10 w-full min-w-0 rounded-lg border border-streamix-border bg-streamix-background px-3 py-2 text-sm outline-none focus:border-streamix-accent'
function valuesOf(draft: TrackValues): TrackValues {
  return {
    locale: draft.locale.trim().toLowerCase().replaceAll('_', '-'),
    label: draft.label.trim(),
    isDefault: draft.isDefault,
    isForced: draft.isForced,
  }
}
export default function VideoTracksTab({
  type,
  context,
  busy,
  onBusy,
  onDirty,
  onPersisted,
  onPreview,
}: {
  type: 'audio' | 'subtitle'
  context: ReturnType<typeof useVideoTracks>
  busy: boolean
  onBusy: (value: boolean) => void
  onDirty: (value: boolean) => void
  onPersisted: () => void
  onPreview: (id: number) => void
}) {
  const { t, locale } = useI18n()
  const { privateRequest } = useAuth()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<TranslationKey | null>(null)
  const [saved, setSaved] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const rows = context.rows.filter((row) => row.type === type)
  function begin(row: VideoTrack | null) {
    const values = {
      locale: row?.locale ?? locale,
      label: row?.label ?? '',
      isDefault: row?.isDefault ?? false,
      isForced: row?.isForced ?? false,
    }
    setDraft({ ...values, id: row?.id ?? null, base: JSON.stringify(valuesOf(values)) })
    setFile(null)
    setError(null)
    setSaved(false)
    onDirty(false)
  }
  function change(next: Draft, nextFile = file) {
    setDraft(next)
    onDirty(JSON.stringify(valuesOf(next)) !== next.base || nextFile !== null)
  }
  function cancel() {
    setDraft(null)
    setFile(null)
    setError(null)
    onDirty(false)
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !context.source || active.current || busy) return
    const values = valuesOf(draft)
    if (
      !/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/.test(values.locale) ||
      values.locale.length > 35 ||
      !values.label ||
      Array.from(values.label).length > 120 ||
      Array.from(values.label).some(
        (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
      )
    ) {
      setError('admin.trackFieldsInvalid')
      return
    }
    const controller = new AbortController()
    active.current = controller
    onBusy(true)
    setError(null)
    try {
      if (draft.id === null) {
        if (!file || !(await validSubtitleFile(file))) {
          setError('admin.subtitleInvalid')
          return
        }
        await uploadVideoSubtitle(privateRequest, context.source, values, file, controller.signal)
      } else
        await saveVideoTrack(privateRequest, context.source, draft.id, values, controller.signal)
      if (controller.signal.aborted) return
      setDraft(null)
      setFile(null)
      onDirty(false)
      setSaved(true)
      onPersisted()
      context.refresh()
    } catch {
      if (!controller.signal.aborted) setError('admin.trackSaveFailed')
    } finally {
      if (active.current === controller) active.current = null
      if (!controller.signal.aborted) onBusy(false)
    }
  }
  function language(code: string) {
    try {
      return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
    } catch {
      return code
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <VideoEditIcon
            name={type === 'audio' ? 'audio' : 'subtitles'}
            className="mt-0.5 size-6 shrink-0 text-streamix-accent"
          />
          <div>
            <h3 className="text-sm font-semibold">
              {t(type === 'audio' ? 'admin.audioTracksTitle' : 'admin.subtitleTracksTitle')}
            </h3>
            <p className="mt-1 text-xs text-streamix-muted">
              {t(type === 'audio' ? 'admin.audioTracksHelp' : 'admin.subtitleTracksHelp')}
            </p>
          </div>
        </div>
        <Button
          size="sm"
          disabled={
            busy || type === 'audio' || !context.source || context.loading || draft !== null
          }
          title={type === 'audio' ? t('admin.audioUploadUnavailable') : undefined}
          onClick={() => begin(null)}
        >
          + {t(type === 'audio' ? 'admin.addAudioTrack' : 'admin.addSubtitle')}
        </Button>
      </div>
      {context.loading && <p className="text-sm text-streamix-muted">{t('admin.tracksLoading')}</p>}
      {(context.error || context.unavailable) && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-streamix-muted">
          <p>
            {t(context.unavailable ? 'admin.tracksSourceUnavailable' : 'admin.tracksLoadFailed')}
          </p>
          <Button size="sm" variant="secondary" disabled={busy} onClick={context.refresh}>
            {t('admin.retry')}
          </Button>
        </div>
      )}
      {!context.loading && !context.error && !context.unavailable && rows.length === 0 && (
        <p className="rounded-lg border border-dashed border-streamix-border p-5 text-center text-sm text-streamix-muted">
          {t('admin.tracksEmpty')}
        </p>
      )}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-streamix-border bg-streamix-background/50 px-3 py-3"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-streamix-panel-soft text-streamix-muted">
              <VideoEditIcon name={type === 'audio' ? 'audio' : 'subtitles'} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {language(row.locale)}
                {row.origin === 'embedded' && (
                  <span className="rounded border border-amber-500/50 bg-amber-500/10 px-1.5 text-[10px] text-amber-300">
                    {t('admin.trackOriginal')}
                  </span>
                )}
              </p>
              <p className="mt-1 break-words text-xs text-streamix-muted">
                {row.label ||
                  t(row.origin === 'embedded' ? 'admin.trackEmbedded' : 'admin.trackExternal')}
              </p>
              {row.processingError && (
                <p className="mt-1 text-xs text-rose-300">{t('admin.trackProcessingFailed')}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px] text-streamix-muted">
              {row.codec && (
                <span className="rounded border border-streamix-border bg-streamix-panel-soft px-2 py-1 uppercase">
                  {row.codec === 'subrip' ? 'SRT' : row.codec === 'webvtt' ? 'VTT' : row.codec}
                </span>
              )}
              {row.isDefault && (
                <span className="rounded border border-emerald-500/40 px-2 py-1 text-emerald-300">
                  {t('admin.trackDefault')}
                </span>
              )}
              {row.isForced && (
                <span className="rounded border border-streamix-border px-2 py-1">
                  {t('admin.trackForced')}
                </span>
              )}
              <span className="rounded border border-streamix-border px-2 py-1">
                {t(
                  row.processingStatus === 'ready'
                    ? 'admin.statusReady'
                    : row.processingStatus === 'failed'
                      ? 'admin.statusFailed'
                      : ['pending', 'running', 'processing'].includes(row.processingStatus)
                        ? 'admin.statusPending'
                        : 'admin.statusOther',
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {type === 'subtitle' && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || row.processingStatus !== 'ready'}
                  className="!text-xs"
                  onClick={() => onPreview(row.id)}
                  aria-label={t('admin.previewSubtitle') + ': ' + (row.label || row.locale)}
                >
                  {t('admin.previewSubtitle')}
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || draft !== null}
                onClick={() => begin(row)}
                aria-label={t('admin.editTrack') + ': ' + (row.label || row.locale)}
              >
                <VideoEditIcon name="edit" />
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled
                title={t('admin.trackDeleteUnavailable')}
                className="!border-rose-400/40 !text-rose-300"
                aria-label={t('admin.deleteTrack') + ': ' + (row.label || row.locale)}
              >
                <VideoEditIcon name="delete" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {draft && (
        <form
          onSubmit={submit}
          className="space-y-3 rounded-xl border border-streamix-accent/60 bg-streamix-panel-soft/50 p-4"
          aria-label={t(draft.id === null ? 'admin.addSubtitle' : 'admin.editTrack')}
        >
          <fieldset disabled={busy} className="space-y-3">
            <legend className="mb-3 text-sm font-semibold">
              {t(draft.id === null ? 'admin.addSubtitle' : 'admin.editTrack')}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-streamix-muted">
                {t('admin.trackLocale')}
                <input
                  required
                  maxLength={35}
                  value={draft.locale}
                  onChange={(event) => change({ ...draft, locale: event.currentTarget.value })}
                  className={control + ' mt-1.5'}
                />
              </label>
              <label className="text-xs text-streamix-muted">
                {t('admin.trackLabel')}
                <input
                  required
                  maxLength={120}
                  value={draft.label}
                  onChange={(event) => change({ ...draft, label: event.currentTarget.value })}
                  className={control + ' mt-1.5'}
                />
              </label>
            </div>
            <p className="text-xs text-streamix-muted">{t('admin.trackLocaleHelp')}</p>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.isDefault}
                  onChange={(event) => change({ ...draft, isDefault: event.currentTarget.checked })}
                />
                {t('admin.trackDefault')}
              </label>
              {type === 'subtitle' && (
                <label className="flex min-h-9 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.isForced}
                    onChange={(event) =>
                      change({ ...draft, isForced: event.currentTarget.checked })
                    }
                  />
                  {t('admin.trackForced')}
                </label>
              )}
            </div>
            {draft.id === null && (
              <SubtitleUploadArea
                file={file}
                disabled={busy}
                onChange={(next) => {
                  setFile(next)
                  change(draft, next)
                }}
              />
            )}
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-rose-300">
              {t(error)}
            </p>
          )}
          <p className="text-xs text-streamix-muted">{t('admin.trackPersistenceHelp')}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="secondary" disabled={busy} onClick={cancel}>
              {t('admin.seriesCancel')}
            </Button>
            <Button size="sm" type="submit" disabled={busy || (draft.id === null && !file)}>
              {t(draft.id === null ? 'admin.uploadSubtitle' : 'admin.applyTrackChanges')}
            </Button>
          </div>
        </form>
      )}
      {type === 'subtitle' && !draft && (
        <SubtitleUploadArea
          file={null}
          disabled={busy || !context.source || context.loading}
          onChange={(next) => {
            if (next) {
              begin(null)
              setFile(next)
              onDirty(true)
            }
          }}
        />
      )}
      {type === 'audio' && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-streamix-border p-4 text-sm text-streamix-muted">
          <VideoEditIcon name="upload" className="size-7 shrink-0 text-streamix-accent" />
          <p className="min-w-0 flex-1">{t('admin.audioUploadUnavailable')}</p>
        </div>
      )}
      {saved && (
        <p role="status" className="text-xs text-emerald-300">
          {t('admin.trackOperationSaved')}
        </p>
      )}
      <p className="text-xs text-streamix-muted">{t('admin.trackDeleteUnavailable')}</p>
    </div>
  )
}
