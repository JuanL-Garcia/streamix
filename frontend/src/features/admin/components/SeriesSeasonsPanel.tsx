import DeleteContentButton from './DeleteContentButton'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../../auth/hooks/useAuth'
import Button from '../../../shared/components/Button'
import VideoEditIcon from './VideoEditIcon'
import SeasonEditorModal from './SeasonEditorModal'
import EpisodeUploadModal from './EpisodeUploadModal'
import { listSeasons, listEpisodes } from '../api/seriesWorkspaceApi'
import type { SeasonItem, EpisodeItem } from '../api/seriesWorkspaceApi'
import { useToast } from '../../../shared/notifications/ToastContext'

type Props = { seriesPoster?: string; seriesTitle?: string; seriesId: number | null; locale: string; busy?: boolean }
type Result<T> = { key: string; rows: T[]; error: boolean }

export default function SeriesSeasonsPanel({ seriesId, seriesTitle, seriesPoster, locale, busy = false }: Props) {
  const { t, formatNumber } = useI18n()
  const { privateRequest } = useAuth()
  const notify = useToast()
  const [seasonAttempt, setSeasonAttempt] = useState(0)
  const [episodeAttempt, setEpisodeAttempt] = useState(0)
  const [seasons, setSeasons] = useState<Result<SeasonItem>>({ key: '', rows: [], error: false })
  const [episodes, setEpisodes] = useState<Result<EpisodeItem>>({ key: '', rows: [], error: false })
  const [selected, setSelected] = useState<SeasonItem | null>(null)
  const [seasonModal, setSeasonModal] = useState<SeasonItem | 'new' | null>(null)
  const [videoModal, setVideoModal] = useState<EpisodeItem | 'new' | null>(null)

  const seasonKey = String(seriesId) + '|' + locale + '|' + seasonAttempt
  const episodeKey = String(selected?.id) + '|' + locale + '|' + episodeAttempt
  const selectedId = selected?.id ?? null

  useEffect(() => {
    if (seriesId === null) return
    const controller = new AbortController()
    listSeasons(privateRequest, seriesId, locale, controller.signal).then(
      rows => { if (!controller.signal.aborted) setSeasons({ key: seasonKey, rows, error: false }) },
      () => { if (!controller.signal.aborted) setSeasons({ key: seasonKey, rows: [], error: true }) },
    )
    return () => controller.abort()
  }, [seriesId, locale, seasonKey, privateRequest])

  useEffect(() => {
    if (selectedId === null) return
    const controller = new AbortController()
    listEpisodes(privateRequest, selectedId, locale, controller.signal).then(
      rows => { if (!controller.signal.aborted) setEpisodes({ key: episodeKey, rows, error: false }) },
      () => { if (!controller.signal.aborted) setEpisodes({ key: episodeKey, rows: [], error: true }) },
    )
    return () => controller.abort()
  }, [selectedId, locale, episodeKey, privateRequest])

  const seasonRows = seasons.key === seasonKey ? seasons.rows : []
  const episodeRows = episodes.key.startsWith(String(selectedId) + '|' + locale + '|') ? episodes.rows : []
  const loadingSeasons = seriesId !== null && seasons.key !== seasonKey
  const loadingEpisodes = selected !== null && episodes.key !== episodeKey
  const nextSeason = Math.min(999, Math.max(0, ...seasonRows.map(row => row.seasonNumber)) + 1)
  const nextEpisode = Math.max(0, ...episodeRows.map(row => row.episodeNumber)) + 1

  function persistSeason(item: SeasonItem) {
    setSeasons(previous => ({ key: seasonKey, error: false,
      rows: [...previous.rows.filter(row => row.id !== item.id), item]
        .sort((a, b) => a.seasonNumber - b.seasonNumber || a.id - b.id) }))
    setSelected(previous => seasonModal === 'new' || previous?.id === item.id ? item : previous)
    setEpisodeAttempt(value => value + 1)
  }

  function persistEpisode(item: EpisodeItem) {
    setEpisodes(previous => ({ key: episodeKey, error: false,
      rows: [...previous.rows.filter(row => row.id !== item.id), item]
        .sort((a, b) => a.episodeNumber - b.episodeNumber || a.id - b.id) }))
  }

  function duration(seconds: number) {
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor(seconds % 3600 / 60)
    return (hours ? hours + ':' + String(minutes).padStart(2, '0') : String(minutes))
      + ':' + String(seconds % 60).padStart(2, '0')
  }

  return (
    <div className="order-3 min-w-0 space-y-4 xl:col-start-2 xl:row-start-2">
      <section aria-label={t('admin.seriesSeasons')} className="min-w-0 rounded-xl border border-streamix-border bg-streamix-panel p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-3 font-semibold"><VideoEditIcon name="segments" className="size-6 shrink-0 text-streamix-accent" />{t('admin.seriesSeasons')} {!loadingSeasons && '(' + formatNumber(seasonRows.length) + ')'}</h2>
            <p className="mt-1 text-xs leading-relaxed text-streamix-muted">{t('admin.seriesSeasonsVisualHelp')}</p>
          </div>
          <Button size="sm" disabled={seriesId === null || busy || loadingSeasons || seasons.error}
            onClick={() => setSeasonModal('new')}>
            + {t('admin.newSeason')}
          </Button>
        </div>
        {seriesId === null ? <div className="rounded-xl border border-streamix-border bg-streamix-background/70 p-5 text-center">
          <svg aria-hidden="true" className="mx-auto mb-3 size-8 text-streamix-muted/60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 7h16v13H4z M8 2l4 5 4-5" /></svg>
          <p className="text-sm font-medium text-streamix-muted">{t('admin.seasonsEmpty')}</p>
          <p className="mt-1 text-xs text-streamix-muted">{t('admin.seriesSeasonsCreateHelp')}</p>
        </div>
          : loadingSeasons ? <p role="status">{t('admin.seasonsLoading')}</p>
            : seasons.error ? <div role="alert" className="space-y-3">
              <p>{t('admin.seasonsLoadFailed')}</p>
              <Button size="sm" variant="secondary" onClick={() => setSeasonAttempt(value => value + 1)}>{t('admin.retry')}</Button>
            </div> : seasonRows.length === 0 ? <p className="rounded-xl border border-streamix-border bg-streamix-background/70 p-6 text-center text-sm text-streamix-muted">{t('admin.seasonsEmpty')}</p>
              : <ul className="space-y-3">
                {seasonRows.map(item => (
                  <li key={item.id} className={['flex min-w-0 flex-wrap items-center gap-3 rounded-xl border p-3',
                    selected?.id === item.id ? 'border-streamix-accent bg-streamix-primary/10' : 'border-streamix-border'].join(' ')}
                    onClick={() => setSelected(item)}
                  >
                    {item.poster && <img src={item.poster} alt="" loading="lazy" referrerPolicy="no-referrer"
                      className="h-20 w-14 shrink-0 rounded-lg object-cover"
                      onError={event => { event.currentTarget.hidden = true }} />}
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-sm font-semibold">{item.name || t('admin.seasonNumber') + ' ' + formatNumber(item.seasonNumber)}</h3>
                      <p className="mt-1 text-xs text-streamix-muted">{t('admin.seasonNumber')}: {formatNumber(item.seasonNumber)}</p>
                      <span className="mt-2 inline-block rounded-full border border-streamix-border px-2 py-1 text-xs">
                        {t(item.isPublished ? 'admin.published' : 'admin.unpublished')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <DeleteContentButton kind="seasons" id={item.id} name={item.name || String(item.seasonNumber)} disabled={busy}
                        onDeleted={() => { if (selected?.id === item.id) setSelected(null); setSeasonAttempt(value => value + 1) }} />
                      <Button size="sm" variant="secondary" disabled={busy}
                        aria-label={t('admin.editSeason') + ': ' + (item.name ?? item.seasonNumber)}
                        onClick={() => setSeasonModal(item)}>
                          {/*t('admin.editSeries')*/}
                        <svg xmlns="http://www.w3.org/2000/svg"
                          width="20" height="20"
                          viewBox="0 0 24 24" fill="none"
                          stroke="blue" stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <path d="M12 20h9"></path>
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
                        </svg>
                      </Button>
                      <Button size="sm" variant="secondary" disabled={busy} aria-pressed={selected?.id === item.id}
                        aria-label={t('admin.viewSeason') + ': ' + (item.name ?? item.seasonNumber)}
                        onClick={() => setSelected(item)}>
                        {/*t('admin.viewSeason')*/}
                        <svg xmlns="http://w3.org" viewBox="0 0 24 24"
                          width="24" height="24"
                          fill="none" stroke="green"
                          stroke-width="2" stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>

                      </Button>
                    </div>
                  </li>
                ))}
              </ul>}
      </section>

      <section aria-label={t('admin.episodes')} className="min-w-0 rounded-xl border border-streamix-border bg-streamix-panel p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-3 font-semibold"><VideoEditIcon name="play" className="size-6 shrink-0 text-streamix-accent" />{t('admin.episodes')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-streamix-muted">{t('admin.seriesEpisodesVisualHelp')}</p>
            {selected && <p className="mt-1 break-words text-sm text-streamix-muted">{selected.name || t('admin.seasonNumber') + ' ' + selected.seasonNumber}</p>}
          </div>
          <Button size="sm" disabled={selected === null || busy || loadingEpisodes || episodes.error}
            onClick={() => setVideoModal('new')}>+ {t('admin.uploadVideo')}</Button>
        </div>
        {!selected ? <div className="rounded-xl border border-streamix-border bg-streamix-background/70 p-5 text-center">
          <svg aria-hidden="true" className="mx-auto mb-3 size-8 text-streamix-muted/60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 3h16v18H4z M9 3v18 M15 3v18 M4 8h5 M15 8h5 M4 16h5 M15 16h5" /></svg>
          <p className="text-sm font-medium text-streamix-muted">{t('admin.selectSeasonHelp')}</p>
        </div>
          : loadingEpisodes && episodeRows.length === 0 ? <p role="status">{t('admin.episodesLoading')}</p>
            : episodes.error ? <div role="alert" className="space-y-3">
              <p>{t('admin.episodesLoadFailed')}</p>
              <Button size="sm" variant="secondary" onClick={() => setEpisodeAttempt(value => value + 1)}>{t('admin.retry')}</Button>
            </div> : episodeRows.length === 0 ? <p className="text-sm text-streamix-muted">{t('admin.episodesEmpty')}</p>
              : <ol className="space-y-2">
                {episodeRows.map(item => <li key={item.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-streamix-border p-3"onClick={() => setVideoModal(item)}
                    aria-label={t('admin.editVideo') + ': ' + (item.title ?? item.episodeNumber)}>

                  {item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"
                    onError={event => { event.currentTarget.hidden = true }} className="h-14 w-20 shrink-0 rounded-lg object-cover" />
                    : <span aria-hidden="true" className="grid h-14 w-20 shrink-0 place-items-center rounded-lg border border-streamix-border text-streamix-accent">▶</span>}
                  <span className="text-sm text-streamix-accent">{formatNumber(item.episodeNumber)}</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-sm font-semibold">{item.title ?? t('admin.seriesUntitled')}</h3>
                    <p className="mt-1 text-xs text-streamix-muted">
                        {item.description && item.description.length > 100
                          ? `${item.description.substring(0, 100)}...`
                          : item.description}
                    </p>
                    <div className="mt-1 episode-segments text-xs text-streamix-muted">
                      <div className="duration-badge">
                        <svg
                          className="duration-icon"
                          xmlns="http://www.w3.org/2000/svg"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.8"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="9"></circle>
                          <path d="M12 7v5l3 2"></path>
                        </svg>
                        <span className="duration-value">{duration(item.duration)}</span>
                      </div>
                      <div className="segment-badge segment-opening">
                        <svg
                          className="segment-icon"
                          xmlns="http://www.w3.org/2000/svg"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path d="M3 5.5v13a1 1 0 0 0 1.55.83l9-6.5a1 1 0 0 0 0-1.66l-9-6.5A1 1 0 0 0 3 5.5Z"/>
                          <path d="M13 5.5v13a1 1 0 0 0 1.55.83l8-6.5a1 1 0 0 0 0-1.66l-8-6.5A1 1 0 0 0 13 5.5Z"/>
                        </svg>
                        <span className="asegment-label">OP</span>
                        <span className="segment-duration">
                          {item.introStart && item.introEnd != null ? duration(item.introEnd - item.introStart): 'null'}
                        </span>
                      </div>
                      <div className="segment-badge segment-ending">
                        <svg
                          className="segment-icon"
                          xmlns="http://www.w3.org/2000/svg"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path d="M21 5.5v13a1 1 0 0 1-1.55.83l-9-6.5a1 1 0 0 1 0-1.66l9-6.5A1 1 0 0 1 21 5.5Z"/>
                          <path d="M11 5.5v13a1 1 0 0 1-1.55.83l-8-6.5a1 1 0 0 1 0-1.66l8-6.5A1 1 0 0 1 11 5.5Z"/>
                        </svg>

                        <span className="segment-label">ED</span>
                        <span className="segment-duration">
                          {item.creditsStart && item.creditsEnd != null ? duration(item.creditsEnd - item.creditsStart): 'null'}
                        </span>

                      </div>
                    </div>

                  </div>
                  <DeleteContentButton kind="videos" id={item.id} name={item.title || String(item.episodeNumber)} disabled={busy}
                    onDeleted={() => setEpisodeAttempt(value => value + 1)} />
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => setVideoModal(item)}
                    aria-label={t('admin.editVideo') + ': ' + (item.title ?? item.episodeNumber)}>
                    {/*t('admin.editSeries')*/}
                    <svg xmlns="http://www.w3.org/2000/svg"
                      className="text-streamix-accent"
                      width="20" height="20"
                      viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="M12 20h9"></path>
                      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
                    </svg>
                  </Button>
                </li>)}
              </ol>}
      </section>

      {seasonModal !== null && seriesId !== null && <SeasonEditorModal
        seriesTitle={seriesTitle} seriesPoster={seriesPoster} registeredSeasons={seasonRows}
        seriesId={seriesId} season={seasonModal === 'new' ? null : seasonModal} nextNumber={nextSeason}
        locale={locale} onPersist={persistSeason}
        onSaved={() => notify({ key: 'admin.seasonSaved' })}
        onClose={() => setSeasonModal(null)} />}
      {videoModal && selected && <EpisodeUploadModal seriesTitle={seriesTitle} season={selected} episode={videoModal === 'new' ? undefined : videoModal}
        nextNumber={nextEpisode} locale={locale}
        onPersist={persistEpisode} onUploaded={() => notify({ key: videoModal === 'new' ? 'admin.videoUploaded' : 'admin.videoSaved' })}
        onClose={() => { setVideoModal(null); setEpisodeAttempt(value => value + 1) }} />}
    </div>
  )
}
