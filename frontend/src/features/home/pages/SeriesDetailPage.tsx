/** Carga temporadas y episodios y elige el punto de reproducción según el avance del usuario. */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import CatalogLayout from '../components/CatalogLayout'
import { useAuth } from '../../auth/hooks/useAuth'
import { useI18n } from '../../../i18n/useI18n'
import Button from '../../../shared/components/Button'
import { ApiError } from '../../../shared/api/ApiError'
import { posterUrl } from '../catalog'
import type { CatalogSeries } from '../catalog'
import '../catalog.css'
import '../series-detail.css'

type Season = {
  id: number
  seasonNumber: number
  name: string | null
  description: string | null
  poster: string | null
  episodeCount: number
}
type Detail = {
  series: Omit<CatalogSeries, 'tags'> & { tags: { code: string; name: string }[] }
  seasons: Season[]
  seasonCount: number
  episodeCount: number
  resume: {
    videoPublicId: string
    seasonId: number
    positionSeconds: number
    completed: boolean
  } | null
  firstVideoPublicId: string | null
}
type Episode = {
  id: number
  publicId: string
  episodeNumber: number
  title: string | null
  description: string | null
  thumbnail: string | null
  duration: number
  positionSeconds: number
  completed: boolean
  started: boolean
  playbackReady: boolean
  audioLocales: string[]
  subtitleLocales: string[]
}
type EpisodePage = {
  data: Episode[]
  pagination: { page: number; pages: number; total: number; limit: number }
}

function PlayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
      <path d="m7 3 15 9-15 9Z" />
    </svg>
  )
}
function durationLabel(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  return total >= 3600
    ? `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
    : `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
function SeasonEpisodes({
  seriesId,
  season,
  onPlay,
}: {
  seriesId: string
  season: Season
  onPlay: (id: string, restart?: boolean) => void
}) {
  const { privateRequest } = useAuth()
  const { t, locale } = useI18n()
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{
    key: string
    episodes: Episode[]
    pages: number
    error: boolean
  } | null>(null)
  // La clave distingue cada carga para no presentar como actual una respuesta anterior.
  const requestKey = page + '|' + attempt
  useEffect(() => {
    const controller = new AbortController()
    void privateRequest<EpisodePage>(
      `/api/me/catalog/series/${seriesId}/seasons/${season.id}/episodes?locale=${locale}&page=${page}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!response.data || !Array.isArray(response.data.data) || !response.data.pagination)
          throw new Error('Invalid episodes')
        const data = response.data
        if (!controller.signal.aborted)
          setResult((previous) => ({
            key: requestKey,
            error: false,
            pages: data.pagination.pages,
            // Las páginas adicionales se acumulan por identificador para evitar episodios duplicados.
            episodes:
              page === 1
                ? data.data
                : [
                    ...new Map(
                      [...(previous?.episodes ?? []), ...data.data].map((item) => [item.id, item]),
                    ).values(),
                  ],
          }))
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            key: requestKey,
            error: true,
            pages: previous?.pages ?? 0,
            episodes: previous?.episodes ?? [],
          }))
      })
    return () => controller.abort()
  }, [seriesId, season.id, locale, page, privateRequest, requestKey])
  const loading = result?.key !== requestKey
  const language = (code: string) => {
    try {
      return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
    } catch {
      return code
    }
  }
  return (
    <section className="series-episodes" aria-labelledby="episodes-title">
      <h2 id="episodes-title">{season.name || `${t('catalog.season')} ${season.seasonNumber}`}</h2>
      <ol className="series-episode-list">
        {result?.episodes.map((episode) => (
          <li
            key={episode.id}
            className={
              'series-episode ' +
              (episode.positionSeconds > 0 && !episode.completed ? 'is-started' : '')
            }
          >
            <span className="series-episode-number">{episode.episodeNumber}</span>
            <div className="series-episode-thumbnail">
              {posterUrl(episode.thumbnail) && (
                <img
                  src={posterUrl(episode.thumbnail)}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.visibility = 'hidden'
                  }}
                />
              )}
              <span>{durationLabel(episode.duration)}</span>
            </div>
            <div className="series-episode-copy">
              <h3>{episode.title || `${t('catalog.episode')} ${episode.episodeNumber}`}</h3>
              {episode.description?.trim() && <p>{episode.description}</p>}
            </div>
            <div className="series-episode-badges">
              {episode.audioLocales.map((code) => (
                <span
                  key={'audio-' + code}
                  className="series-track-badge audio"
                  title={`${t('catalog.audio')}: ${language(code)}`}
                  aria-label={`${t('catalog.audio')}: ${language(code)}`}
                >
                  ♫ {code.toUpperCase()}
                </span>
              ))}
              {episode.subtitleLocales.map((code) => (
                <span
                  key={'sub-' + code}
                  className="series-track-badge subtitle"
                  title={`${t('catalog.subtitles')}: ${language(code)}`}
                  aria-label={`${t('catalog.subtitles')}: ${language(code)}`}
                >
                  CC {code.toUpperCase()}
                </span>
              ))}
            </div>
            <div className="series-episode-actions">
              <button
                className="series-play-button"
                disabled={!episode.playbackReady}
                aria-label={`${t('catalog.play')}: ${episode.title || episode.episodeNumber}`}
                onClick={() => onPlay(episode.publicId)}
              >
                <PlayIcon />
              </button>
              {(episode.started || episode.positionSeconds > 0 || episode.completed) && (
                <details
                  className="series-episode-menu"
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                      event.currentTarget.open = false
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.currentTarget.open = false
                      event.currentTarget.querySelector('summary')?.focus()
                    }
                  }}
                >
                  <summary aria-label={`${t('catalog.episodeOptions')} ${episode.episodeNumber}`}>
                    ⋮
                  </summary>
                  <button
                    disabled={!episode.playbackReady}
                    onClick={(event) => {
                      event.currentTarget.closest('details')?.removeAttribute('open')
                      onPlay(episode.publicId, true)
                    }}
                  >
                    {t('catalog.restart')}
                  </button>
                </details>
              )}
            </div>
          </li>
        ))}
      </ol>
      {loading && (
        <p role="status" className="my-5 text-sm text-streamix-muted">
          {t('catalog.loading')}
        </p>
      )}
      {result?.error && (
        <div role="alert" className="my-5">
          <p>{t('catalog.error')}</p>
          <Button size="sm" onClick={() => setAttempt((value) => value + 1)}>
            {t('catalog.retry')}
          </Button>
        </div>
      )}
      {result && !loading && !result.error && !result.episodes.length && (
        <p className="catalog-empty">{t('catalog.noEpisodes')}</p>
      )}
      {result && !result.error && page < result.pages && (
        <div className="series-load-more">
          <Button
            size="sm"
            variant="secondary"
            disabled={loading}
            onClick={() => setPage((value) => value + 1)}
          >
            <span aria-hidden="true">⌄</span>
            {t('catalog.moreEpisodes')}
          </Button>
        </div>
      )}
    </section>
  )
}

export default function SeriesDetailPage() {
  const { seriesId = '' } = useParams()
  const navigate = useNavigate()
  const { privateRequest } = useAuth()
  const { t, locale } = useI18n()
  const [params, setParams] = useSearchParams()
  const [attempt, setAttempt] = useState(0)
  const [tab, setTab] = useState('seasons')
  const [result, setResult] = useState<{
    key: string
    data: Detail | null
    notFound: boolean
  } | null>(null)
  const key = seriesId + '|' + locale + '|' + attempt
  useEffect(() => {
    const controller = new AbortController()
    void privateRequest<Detail>(`/api/me/catalog/series/${seriesId}?locale=${locale}`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.data?.series || !Array.isArray(response.data.seasons))
          throw new Error('Invalid detail')
        if (!controller.signal.aborted) setResult({ key, data: response.data, notFound: false })
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            data: null,
            notFound: error instanceof ApiError && error.status === 404,
          })
      })
    return () => controller.abort()
  }, [seriesId, locale, key, privateRequest])
  const current = result?.key === key ? result : null
  const detail = current?.data
  const selected =
    detail?.seasons.find((item) => item.id === Number(params.get('season'))) ??
    detail?.seasons.find((item) => item.id === detail.resume?.seasonId) ??
    detail?.seasons[0]
  const play = (id: string, restart = false) =>
    navigate('/watch/' + encodeURIComponent(id) + (restart ? '?restart=1' : ''))
  const words = detail?.series.title?.trim().split(/\s+/) ?? []
  const split = words.length > 1 ? Math.ceil(words.length / 2) : words.length
  const cta = detail?.resume?.videoPublicId ?? detail?.firstVideoPublicId
  return (
    <CatalogLayout>
      {!current && (
        <p role="status" className="catalog-section pt-12">
          {t('catalog.loading')}
        </p>
      )}
      {current && !detail && (
        <div className="catalog-section pt-12">
          <p role="alert">{t(current.notFound ? 'catalog.notFound' : 'catalog.error')}</p>
          {!current.notFound && (
            <Button className="mt-4" onClick={() => setAttempt((value) => value + 1)}>
              {t('catalog.retry')}
            </Button>
          )}
          <Link to="/" className="mt-6 block text-streamix-accent">
            {t('catalog.home')}
          </Link>
        </div>
      )}
      {detail && (
        <>
          <section className="series-detail-hero">
            {posterUrl(detail.series.poster) && (
              <img
                className="series-detail-art"
                src={posterUrl(detail.series.poster)}
                alt=""
                onError={(e) => {
                  e.currentTarget.style.visibility = 'hidden'
                }}
              />
            )}
            <nav className="series-breadcrumb" aria-label={t('catalog.navigation')}>
              <Link to="/">{t('catalog.home')}</Link>
              <span>›</span>
              <Link to="/?view=releases">{t('catalog.breadcrumbSeries')}</Link>
              <span>›</span>
              <span>{detail.series.title}</span>
            </nav>
            <div className="series-detail-copy">
              <h1>
                {words.length === 1 ? (
                  <span>
                    {words[0].slice(0, Math.ceil(words[0].length / 2))}
                    <span className="series-title-accent">
                      {words[0].slice(Math.ceil(words[0].length / 2))}
                    </span>
                  </span>
                ) : (
                  <>
                    <span>{words.slice(0, split).join(' ')} </span>
                    <span className="series-title-accent">{words.slice(split).join(' ')}</span>
                  </>
                )}
              </h1>
              <div className="series-detail-meta">
                <span className="catalog-badge">{detail.series.ageLabel}</span>
                <span>
                  {detail.seasonCount}{' '}
                  {t(detail.seasonCount === 1 ? 'catalog.seasonSingular' : 'catalog.seasonUnit')}
                </span>
                <span>
                  {detail.episodeCount}{' '}
                  {t(detail.episodeCount === 1 ? 'catalog.episodeSingular' : 'catalog.episodeUnit')}
                </span>
              </div>
              <div className="series-tag-links">
                {detail.series.tags.map((tag) => (
                  <Link key={tag.code} to={'/?view=releases&tag=' + encodeURIComponent(tag.code)}>
                    {tag.name}
                  </Link>
                ))}
              </div>
              {detail.series.description?.trim() && (
                <p className="series-detail-description">{detail.series.description}</p>
              )}
              <Button
                className="series-main-cta"
                disabled={!cta}
                onClick={() => {
                  if (cta) play(cta)
                }}
              >
                <PlayIcon />
                {t(detail.resume ? 'catalog.continue' : 'catalog.details')}
              </Button>
            </div>
          </section>
          <div className="series-detail-body">
            <div className="series-tabs" role="tablist" aria-label={t('catalog.breadcrumbSeries')}>
              {(['seasons', 'recommendations'] as const).map((value) => (
                <button
                  key={value}
                  role="tab"
                  id={'tab-' + value}
                  aria-selected={tab === value}
                  aria-controls={'panel-' + value}
                  tabIndex={tab === value ? 0 : -1}
                  onClick={() => setTab(value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'ArrowLeft' ||
                      event.key === 'ArrowRight' ||
                      event.key === 'Home' ||
                      event.key === 'End'
                    ) {
                      event.preventDefault()
                      const next =
                        event.key === 'Home'
                          ? 'seasons'
                          : event.key === 'End'
                            ? 'recommendations'
                            : value === 'seasons'
                              ? 'recommendations'
                              : 'seasons'
                      setTab(next)
                      document.getElementById('tab-' + next)?.focus()
                    }
                  }}
                >
                  {t(`catalog.${value}`)}
                </button>
              ))}
            </div>
            <section
              role="tabpanel"
              id="panel-seasons"
              aria-labelledby="tab-seasons"
              hidden={tab !== 'seasons'}
            >
              <div className="series-season-cards" aria-label={t('catalog.seasons')}>
                {detail.seasons.map((season) => (
                  <button
                    key={season.id}
                    className={
                      'series-season-card ' + (selected?.id === season.id ? 'is-selected' : '')
                    }
                    aria-pressed={selected?.id === season.id}
                    onClick={() => {
                      const next = new URLSearchParams(params)
                      next.set('season', String(season.id))
                      setParams(next)
                    }}
                  >
                    {posterUrl(season.poster) && (
                      <img
                        src={posterUrl(season.poster)}
                        alt=""
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.visibility = 'hidden'
                        }}
                      />
                    )}
                    <span>
                      <strong>
                        {season.name || `${t('catalog.season')} ${season.seasonNumber}`}
                      </strong>
                      <small>
                        {season.episodeCount}{' '}
                        {t(
                          season.episodeCount === 1
                            ? 'catalog.episodeSingular'
                            : 'catalog.episodeUnit',
                        )}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              {selected ? (
                <>
                  <SeasonEpisodes
                    key={selected.id + '|' + locale + '|' + attempt}
                    seriesId={seriesId}
                    season={selected}
                    onPlay={play}
                  />
                  {selected.description?.trim() && (
                    <aside className="series-about" aria-labelledby="about-season-title">
                      {posterUrl(selected.poster) && (
                        <img src={posterUrl(selected.poster)} alt="" loading="lazy" />
                      )}
                      <div>
                        <h2 id="about-season-title">{t('catalog.aboutSeason')}</h2>
                        <p>{selected.description}</p>
                      </div>
                    </aside>
                  )}
                </>
              ) : (
                <p className="catalog-empty">{t('catalog.noEpisodes')}</p>
              )}
            </section>
            <section
              role="tabpanel"
              id="panel-recommendations"
              aria-labelledby="tab-recommendations"
              hidden={tab !== 'recommendations'}
            >
              <p className="catalog-empty mt-8">{t('catalog.pendingRecommendations')}</p>
            </section>
          </div>
        </>
      )}
    </CatalogLayout>
  )
}
