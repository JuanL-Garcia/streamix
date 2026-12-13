/** Coordina la creación del episodio y el envío del archivo a la cola de subidas. */
import { useUploads } from '../../uploads/UploadContext'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import { supportedLocales } from '../../../i18n/locales'
import type { TranslationDrafts } from '../../../shared/components/TranslationEditor'
import type { TranslationKey } from '../../../i18n/resources'
import { useAuth } from '../../auth/hooks/useAuth'
import { ApiError } from '../../../shared/api/ApiError'
import Button from '../../../shared/components/Button'
import ContentModal from './ContentModal'
import VideoFileDropZone from './VideoFileDropZone'
import VideoInformationTab from './VideoInformationTab'
import VideoSegmentsTab from './VideoSegmentsTab'
import VideoEditTabs from './VideoEditTabs'
import type { VideoTab } from './VideoEditTabs'
import VideoTracksTab from './VideoTracksTab'
import { useVideoTracks } from '../hooks/useVideoTracks'
import { markerFields } from './videoMarkers'
import type { MarkerField } from './videoMarkers'
import { formatVideoTime, parseVideoTime } from './videoTime'
import { markersValid } from './videoMarkers'
import { saveEpisode, readEpisode } from '../api/seriesWorkspaceApi'
import type { EpisodeItem, EpisodeValues, SeasonItem } from '../api/seriesWorkspaceApi'

type Props = {
  episode?: EpisodeItem
  seriesTitle?: string
  season: SeasonItem
  nextNumber: number
  locale: string
  onPersist: (item: EpisodeItem) => void
  onUploaded: () => void
  onClose: () => void
}
export default function EpisodeUploadModal({
  episode,
  seriesTitle,
  season,
  nextNumber,
  locale,
  onPersist,
  onUploaded,
  onClose,
}: Props) {
  const { t } = useI18n()
  const { privateRequest } = useAuth()
  const uploads = useUploads()
  const [contentLocale] = useState(locale)
  const [values, setValues] = useState<EpisodeValues>({
    title: episode?.title ?? '',
    description: episode?.description ?? '',
    episodeNumber: episode?.episodeNumber ?? nextNumber,
    duration: episode?.duration ?? 0,
    introStart: episode?.introStart ?? null,
    introEnd: episode?.introEnd ?? null,
    creditsStart: episode?.creditsStart ?? null,
    creditsEnd: episode?.creditsEnd ?? null,
  })
  const [original, setOriginal] = useState(values)
  const [drafts, setDrafts] = useState<TranslationDrafts>({})
  const [originalDrafts, setOriginalDrafts] = useState<TranslationDrafts>({})
  const [translationsLoading, setTranslationsLoading] = useState(!!episode)
  const [translationsFailed, setTranslationsFailed] = useState(false)
  const [processed, setProcessed] = useState<EpisodeItem | null>(null)
  const [processingCheckFailed, setProcessingCheckFailed] = useState(false)
  const playbackEpisode = processed ?? episode
  const processingReady = playbackEpisode?.playbackReady === true
  const [activeTab, setActiveTab] = useState<VideoTab>('information')
  const [segmentsVisited, setSegmentsVisited] = useState(false)
  const [tracksVisited, setTracksVisited] = useState(false)
  const [trackBusy, setTrackBusy] = useState(false)
  const [audioDirty, setAudioDirty] = useState(false)
  const [subtitleDirty, setSubtitleDirty] = useState(false)
  const [trackPersisted, setTrackPersisted] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [subtitleId, setSubtitleId] = useState<number | null>(null)
  const id = useId()
  const tracks = useVideoTracks(episode?.publicId, tracksVisited)
  const [timeDrafts, setTimeDrafts] = useState<Record<MarkerField | 'duration', string>>(() => ({
    duration: formatVideoTime(values.duration),
    introStart: formatVideoTime(values.introStart),
    introEnd: formatVideoTime(values.introEnd),
    creditsStart: formatVideoTime(values.creditsStart),
    creditsEnd: formatVideoTime(values.creditsEnd),
  }))
  const saved = useRef<EpisodeItem | null>(episode ?? null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [previewReady, setPreviewReady] = useState(false)
  const active = useRef<AbortController | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [invalidFile, setInvalidFile] = useState(false)
  const [phase, setPhase] = useState<'details' | 'upload' | null>(null)
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  useEffect(() => {
    if (!episode) return
    const controller = new AbortController()
    void Promise.all(
      supportedLocales.map(async (language) => {
        const row = await readEpisode(
          privateRequest,
          episode.id,
          season.id,
          language.code,
          controller.signal,
        )
        return [
          language.code,
          row.resolvedLocale === language.code
            ? { name: row.title ?? '', description: row.description ?? '' }
            : { name: '', description: '' },
        ] as const
      }),
    )
      .then((rows) => {
        if (controller.signal.aborted) return
        const loaded = Object.fromEntries(rows)
        setDrafts(loaded)
        setOriginalDrafts(loaded)
        setTranslationsLoading(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTranslationsFailed(true)
          setTranslationsLoading(false)
        }
      })
    return () => controller.abort()
  }, [episode, season.id, privateRequest])

  useEffect(() => {
    if (!episode || episode.playbackReady) return
    const controller = new AbortController()
    let timer: number | undefined
    async function refresh() {
      if (controller.signal.aborted) return
      if (document.visibilityState === 'hidden') {
        timer = window.setTimeout(refresh, 5000)
        return
      }
      try {
        const row = await readEpisode(
          privateRequest,
          episode!.id,
          season.id,
          contentLocale,
          controller.signal,
        )
        if (controller.signal.aborted) return
        setProcessingCheckFailed(false)
        if (row.playbackReady) {
          setProcessed(row)
          setValues((previous) => ({ ...previous, duration: row.duration }))
          setOriginal((previous) => ({ ...previous, duration: row.duration }))
          setTimeDrafts((previous) => ({ ...previous, duration: formatVideoTime(row.duration) }))
          return
        }
      } catch {
        if (controller.signal.aborted) return
        setProcessingCheckFailed(true)
      }
      timer = window.setTimeout(refresh, 5000)
    }
    timer = window.setTimeout(refresh, 5000)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [episode, season.id, contentLocale, privateRequest])

  function update<K extends keyof EpisodeValues>(field: K, value: EpisodeValues[K]) {
    setValues((previous) => ({ ...previous, [field]: value }))
  }
  const markReady = useCallback(() => setPreviewReady(true), [])
  const markPersisted = useCallback(() => setTrackPersisted(true), [])
  const tracksDirty = audioDirty || subtitleDirty
  const metadataDirty =
    JSON.stringify(values) !== JSON.stringify(original) ||
    JSON.stringify(
      Object.entries(drafts)
        .filter(([, draft]) => draft.name || draft.description)
        .sort(),
    ) !==
      JSON.stringify(
        Object.entries(originalDrafts)
          .filter(([, draft]) => draft.name || draft.description)
          .sort(),
      ) ||
    (['duration', ...markerFields] as const).some(
      (field) => timeDrafts[field] !== formatVideoTime(original[field]),
    )
  function changeTab(tab: VideoTab) {
    if (phase !== null || trackBusy || (!processingReady && tab !== 'information')) return
    if (tab !== 'segments') videoRef.current?.pause()
    if (tab === 'segments') setSegmentsVisited(true)
    if (tab === 'audio' || tab === 'subtitles') setTracksVisited(true)
    setActiveTab(tab)
  }
  function requestClose() {
    if (phase !== null || trackBusy) return
    videoRef.current?.pause()
    if (metadataDirty || tracksDirty || file) setDiscard(true)
    else onClose()
  }
  function draftTime(field: MarkerField | 'duration', text: string) {
    setTimeDrafts((previous) => ({ ...previous, [field]: text }))
    const parsed = parseVideoTime(text)
    if (field === 'duration') update(field, parsed ?? NaN)
    else update(field, parsed)
  }
  function captureTime(field: MarkerField, value: number | null) {
    update(field, value)
    setTimeDrafts((previous) => ({ ...previous, [field]: formatVideoTime(value) }))
  }
  function previewSubtitle(trackId: number) {
    setSubtitleId(trackId)
    changeTab('segments')
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      active.current ||
      trackBusy ||
      (!episode && !file) ||
      invalidFile ||
      (episode && tracksDirty)
    )
      return
    if (translationsLoading || translationsFailed) return
    setShowErrors(true)
    const translations = Object.entries(drafts)
      .filter(([, draft]) => draft.name.trim())
      .map(([language, draft]) => ({
        locale: language,
        title: draft.name.trim(),
        description: draft.description,
      }))
    const invalidTranslation = Object.entries(drafts).some(
      ([language, draft]) =>
        (!draft.name.trim() &&
          (!!draft.description.trim() || !!originalDrafts[language]?.name.trim())) ||
        Array.from(draft.name).length > 255 ||
        Array.from(draft.description).length > 2000,
    )
    if (
      invalidTranslation ||
      (!episode && translations.length === 0) ||
      !Number.isSafeInteger(values.episodeNumber) ||
      values.episodeNumber < 1 ||
      values.episodeNumber > 2147483647 ||
      !Number.isSafeInteger(values.duration) ||
      values.duration < 0 ||
      values.duration > 2147483647
    ) {
      setErrorKey('admin.videoInfoInvalid')
      changeTab('information')
      return
    }
    const primary = translations.find((row) => row.locale === contentLocale) ?? translations[0]
    const changedTranslations = translations.filter((row) => {
      const previous = originalDrafts[row.locale]
      return !previous || previous.name !== row.title || previous.description !== row.description
    })
    if (!markersValid(values)) {
      setErrorKey('admin.markersInvalid')
      if (episode) changeTab('segments')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setErrorKey(null)
    setPhase('details')
    let metadataSaved = false
    try {
      saved.current = await saveEpisode(
        privateRequest,
        saved.current?.id ?? null,
        season.id,
        episode ? contentLocale : primary!.locale,
        { ...values, title: primary?.title ?? values.title, translations: changedTranslations },
        file,
        controller.signal,
        { preserveProcessingFields: !processingReady },
      )
      metadataSaved = true
      if (controller.signal.aborted) return
      onPersist(saved.current)
      if (file) {
        uploads.enqueue({
          publicId: saved.current.publicId,
          title: saved.current.title ?? file.name,
          file,
        })
      }
      if (!controller.signal.aborted) {
        if (!file) onUploaded()
        onClose()
      }
    } catch (error) {
      if (controller.signal.aborted) return
      const api = error instanceof ApiError ? error : null
      setErrorKey(
        api?.status === 413
          ? 'admin.videoFileInvalid'
          : metadataSaved
            ? 'admin.videoUploadFailed'
            : api?.status === 409
              ? 'admin.contentConflict'
              : api?.status === 403
                ? 'auth.forbidden'
                : 'admin.videoSaveFailed',
      )
    } finally {
      if (!controller.signal.aborted) setPhase(null)
      if (active.current === controller) active.current = null
    }
  }

  const busy = phase !== null || trackBusy
  const unavailable = busy || translationsLoading || translationsFailed
  return (
    <ContentModal
      title={t(episode ? 'admin.editVideo' : 'admin.uploadVideo')}
      wide
      busy={busy}
      locked={discard}
      onClose={requestClose}
      header={
        <div className="mt-2 flex min-w-0 items-center gap-3">
          {playbackEpisode?.thumbnail ? (
            <img
              src={playbackEpisode.thumbnail}
              alt=""
              className="h-16 w-28 shrink-0 rounded-lg border border-streamix-border object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid h-16 w-28 shrink-0 place-items-center rounded-lg border border-streamix-border bg-streamix-panel-soft text-streamix-accent"
            >
              ▶
            </span>
          )}
          <div className="min-w-0">
            <p className="break-words text-base font-semibold">
              {seriesTitle || episode?.title || t('admin.seriesUntitled')}
            </p>
            <p className="mt-1 text-xs text-streamix-muted">
              {t('admin.videoSeasonLabel')} {season.seasonNumber} / {t('admin.videoEpisodeLabel')}{' '}
              {values.episodeNumber || episode?.episodeNumber}
            </p>
          </div>
        </div>
      }
      navigation={
        <VideoEditTabs
          id={id}
          active={activeTab}
          disabled={unavailable || discard}
          processingReady={processingReady}
          onChange={changeTab}
        />
      }
      footer={
        discard ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">{t('admin.discardVideoChanges')}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" autoFocus onClick={() => setDiscard(false)}>
                {t('admin.keepEditing')}
              </Button>
              <Button size="sm" onClick={onClose}>
                {t('admin.discardChanges')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-xs text-streamix-muted">
              <p className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={
                    'size-2.5 rounded-full ' +
                    (metadataDirty || tracksDirty || file ? 'bg-emerald-500' : 'bg-slate-500')
                  }
                />
                {t(
                  metadataDirty || tracksDirty || file
                    ? 'admin.videoUnsavedChanges'
                    : 'admin.videoNoChanges',
                )}
              </p>
              {tracksDirty && <p className="mt-1 max-w-md">{t('admin.saveTrackFirst')}</p>}
              {trackPersisted && !tracksDirty && (
                <p className="mt-1 max-w-md">{t('admin.trackPersistedFooter')}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={busy} onClick={requestClose}>
                {t('admin.seriesCancel')}
              </Button>
              <Button
                size="sm"
                type="submit"
                form={id + '-form'}
                disabled={
                  unavailable ||
                  tracksDirty ||
                  invalidFile ||
                  (!episode && !file) ||
                  (episode ? !metadataDirty : false)
                }
              >
                {t(
                  phase === 'upload'
                    ? 'admin.uploadingVideo'
                    : phase
                      ? 'admin.savingContent'
                      : episode
                        ? 'admin.seriesSave'
                        : 'admin.uploadVideo',
                )}
              </Button>
            </div>
          </div>
        )
      }
    >
      {errorKey && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-rose-400/40 p-3 text-sm text-rose-300"
        >
          {t(errorKey)}
        </p>
      )}
      {phase && (
        <p role="status" className="mb-3 text-sm text-streamix-accent">
          {t(phase === 'upload' ? 'admin.uploadingVideo' : 'admin.savingContent')}
        </p>
      )}
      {translationsLoading && (
        <p role="status" className="mb-3 text-sm text-streamix-muted">
          {t('admin.videoTranslationsLoading')}
        </p>
      )}
      {translationsFailed && (
        <p role="alert" className="mb-3 text-sm text-rose-300">
          {t('admin.videoTranslationsFailed')}
        </p>
      )}
      {!processingReady && (
        <p className="mb-4 rounded-lg border border-streamix-border p-3 text-sm text-streamix-muted">
          {t(processingCheckFailed ? 'admin.videoProcessingCheckFailed' : 'admin.videoTabsPending')}
        </p>
      )}
      <form id={id + '-form'} onSubmit={submit} noValidate>
        <fieldset disabled={unavailable}>
          <section
            id={id + '-panel-information'}
            role="tabpanel"
            aria-labelledby={id + '-tab-information'}
            hidden={activeTab !== 'information'}
          >
            <VideoInformationTab
              episode={playbackEpisode}
              season={season}
              values={values}
              durationDraft={timeDrafts.duration}
              contentLocale={contentLocale}
              showErrors={showErrors}
              update={update}
              drafts={drafts}
              onTranslationChange={(language, draft) =>
                setDrafts((previous) => ({ ...previous, [language]: draft }))
              }
              disabled={unavailable}
              processingReady={processingReady}
              setDuration={(value) => draftTime('duration', value)}
            />
            {!episode && (
              <div className="mt-5">
                <VideoFileDropZone
                  file={file}
                  disabled={busy}
                  onChange={setFile}
                  onValidityChange={setInvalidFile}
                />
                <p className="mt-3 text-xs text-streamix-muted">{t('admin.videoProcessingHelp')}</p>
              </div>
            )}
          </section>
          <section
            id={id + '-panel-segments'}
            role="tabpanel"
            aria-labelledby={id + '-tab-segments'}
            hidden={activeTab !== 'segments'}
          >
            {segmentsVisited && playbackEpisode && processingReady && (
              <VideoSegmentsTab
                episode={playbackEpisode}
                values={values}
                drafts={timeDrafts}
                videoRef={videoRef}
                active={activeTab === 'segments'}
                ready={previewReady}
                onReady={markReady}
                onDraft={draftTime}
                onTime={captureTime}
                subtitleId={subtitleId}
              />
            )}
          </section>
        </fieldset>
      </form>
      {(['audio', 'subtitles'] as const).map((tab) => (
        <section
          key={tab}
          id={id + '-panel-' + tab}
          role="tabpanel"
          aria-labelledby={id + '-tab-' + tab}
          hidden={activeTab !== tab}
        >
          {tracksVisited && processingReady && (
            <VideoTracksTab
              key={tab + (tracks.source ?? '')}
              type={tab === 'audio' ? 'audio' : 'subtitle'}
              context={tracks}
              busy={busy}
              onBusy={setTrackBusy}
              onDirty={tab === 'audio' ? setAudioDirty : setSubtitleDirty}
              onPersisted={markPersisted}
              onPreview={previewSubtitle}
            />
          )}
        </section>
      ))}
    </ContentModal>
  )
}
