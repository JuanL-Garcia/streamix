/** Combina destacados, Continuar viendo y resultados paginados conservando los filtros de búsqueda. */
import ContinueWatchingCarousel from '../components/ContinueWatchingCarousel'
import { usePlaybackSync } from '../../playback/sync/PlaybackSyncContext'
import TagMultiSelect from '../../admin/components/TagMultiSelect'
import { useEffect, useId, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/hooks/useAuth'
import { isAdministrator } from '../../auth/session/roleAccess'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import CatalogLayout from '../components/CatalogLayout'
import { genres, posterUrl } from '../catalog'
import type { Catalog, CatalogSeries } from '../catalog'
import { listTagOptions, normalizeSeriesQuery } from '../../admin/api/seriesApi'
import type { TagOption } from '../../admin/api/seriesApi'
import Button from '../../../shared/components/Button'
import '../catalog.css'

function UserCatalog() {
  const { state, privateRequest, persistenceAvailable } = useAuth()
  const { t, locale } = useI18n()
  const [params, setParams] = useSearchParams()
  const [result, setResult] = useState<{
    key: string
    data: Catalog | null
    error: boolean
  } | null>(null)
  const [tags, setTags] = useState<TagOption[]>([])
  const [tagsStatus, setTagsStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const live = usePlaybackSync()
  const [liveVersion, setLiveVersion] = useState(0)
  useEffect(() => live?.subscribe(() => setLiveVersion((value) => value + 1)), [live])
  const [slide, setSlide] = useState(0)
  const navigate = useNavigate()
  const formId = useId()
  const query = normalizeSeriesQuery(params)
  const genre = params.get('genre') ?? ''
  if (genre) query.set('genre', genre)
  query.set('locale', locale)
  for (const tag of query.getAll('tag')) query.append('tags[]', tag)
  query.delete('tag')
  query.delete('isPublished')
  const queryString = query.toString()
  const key =
    queryString + '|' + attempt + '|' + (state.user?.preferences.adultContentEnabled ?? false)
  useEffect(() => {
    const controller = new AbortController()
    const revision = live?.version
    void privateRequest<Catalog>('/api/me/catalog?' + queryString, {
      signal: controller.signal,
    })
      .then((response) => {
        const data = response.data
        if (
          !data ||
          !Array.isArray(data.featured) ||
          !Array.isArray(data.continueWatching) ||
          !Array.isArray(data.data) ||
          !data.pagination
        )
          throw new Error('Invalid catalog')
        if (!controller.signal.aborted && revision === live?.version)
          setResult({ key, data, error: false })
      })
      .catch(() => {
        if (!controller.signal.aborted && revision === live?.version)
          setResult((previous) =>
            previous?.key === key && previous.data ? previous : { key, data: null, error: true },
          )
      })
    return () => controller.abort()
  }, [key, queryString, privateRequest, live, liveVersion])
  useEffect(() => {
    const controller = new AbortController()
    void listTagOptions(privateRequest, locale, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setTags(data)
          setTagsStatus('ready')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setTagsStatus('error')
      })
    return () => controller.abort()
  }, [privateRequest, locale, attempt])
  const current = result?.key === key ? result : null
  const data = current?.data
  const featured = data?.featured ?? []
  const hero = featured.length ? featured[slide % featured.length] : null
  const browse = [...params.keys()].some((name) => name !== 'page')
  const adult = state.user?.preferences.adultContentEnabled ?? false
  const genreKey =
    (genres as readonly string[]).includes(genre) || genre === 'adult'
      ? (`catalog.${genre}` as TranslationKey)
      : null
  const heading = params.get('search')
    ? t('catalog.searchResults')
    : genreKey
      ? t(genreKey)
      : t('catalog.releases')
  const choose = (series: CatalogSeries) => navigate('/series/' + series.id)
  return (
    <CatalogLayout>
      <h1 className="sr-only">{t('common.homeTitle')}</h1>
      {!persistenceAvailable && (
        <p role="status" className="catalog-section mt-5 text-sm text-streamix-muted">
          {t('auth.memorySession')}
        </p>
      )}
      {!current && (
        <p role="status" className="catalog-section pt-16">
          {t('catalog.loading')}
        </p>
      )}
      {current?.error && (
        <div className="catalog-section pt-16">
          <p role="alert" className="mb-4">
            {t('catalog.error')}
          </p>
          <Button onClick={() => setAttempt((value) => value + 1)}>{t('catalog.retry')}</Button>
        </div>
      )}
      {data && !browse && (
        <>
          {hero ? (
            <section className="catalog-hero" aria-label={t('catalog.featured')}>
              {posterUrl(hero.poster) && (
                <img
                  key={hero.id}
                  src={posterUrl(hero.poster)}
                  alt=""
                  className="catalog-hero-art"
                  onError={(event) => {
                    event.currentTarget.style.visibility = 'hidden'
                  }}
                />
              )}
              <div className="catalog-hero-copy">
                <p className="catalog-eyebrow">{t('catalog.featured')}</p>
                <h2 className="mt-4 text-[clamp(32px,4.5vw,62px)] font-extrabold leading-[1.06] tracking-tight mb-5">
                  {hero.title ?? '—'}
                </h2>
                <p className="mb-4 flex flex-wrap items-center gap-3 text-xs text-streamix-muted">
                  <span className="catalog-badge">{hero.ageLabel}</span>
                  {hero.tags.slice(0, 3).join(' · ')}
                </p>
                <p className="catalog-hero-description">{hero.description}</p>
                <Button className="mt-6" onClick={() => choose(hero)}>
                  <span aria-hidden="true">{'▶'}</span> {t('catalog.details')}
                </Button>
              </div>
              {featured.length > 1 && (
                <>
                  <button
                    className="catalog-hero-arrow prev"
                    aria-label={t('catalog.previous')}
                    onClick={() =>
                      setSlide((value) => (value + featured.length - 1) % featured.length)
                    }
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      width="24"
                      height="24"
                    >
                      <path
                        d="M15 18l-6-6 6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  <button
                    className="catalog-hero-arrow next"
                    aria-label={t('catalog.next')}
                    onClick={() => setSlide((value) => (value + 1) % featured.length)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      width="24"
                      height="24"
                    >
                      <path
                        d="M9 18l6-6-6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  <div className="catalog-dots">
                    {featured.map((item, index) => (
                      <button
                        key={item.id}
                        aria-label={t('catalog.slide') + ': ' + item.title}
                        aria-pressed={slide % featured.length === index}
                        onClick={() => setSlide(index)}
                      />
                    ))}
                  </div>
                </>
              )}
            </section>
          ) : (
            <div className="catalog-section pt-10">
              <p className="catalog-empty">{t('catalog.empty')}</p>
            </div>
          )}
          <ContinueWatchingCarousel items={data.continueWatching} onChoose={choose} />
        </>
      )}
      <section className={'catalog-section ' + (browse ? 'pt-8' : '')}>
        {browse && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="catalog-section-title">
              {heading}
              {params.get('search') && (
                <span className="ml-2 text-streamix-accent">
                  {'“'}
                  {params.get('search')}
                  {'”'}
                </span>
              )}
            </h2>
            {data && (
              <p className="text-xs text-streamix-muted">
                {data.pagination.total} {t('catalog.results')}
              </p>
            )}
          </div>
        )}
        <details className="catalog-filter mb-6" key={params.toString()}>
          <summary>{t('catalog.filters')}</summary>
          <form
            id={formId}
            onSubmit={(event) => {
              event.preventDefault()
              const values = new FormData(event.currentTarget)
              const next = new URLSearchParams(params)
              next.delete('tag')
              for (const value of values.getAll('tag')) next.append('tag', String(value))
              for (const name of ['ageRating', 'match', 'sort', 'order', 'limit']) {
                next.delete(name)
                const value = String(values.get(name) ?? '')
                if (value) next.set(name, value)
              }
              next.delete('page')
              next.set('view', 'releases')
              setParams(next)
            }}
          >
            <div className="catalog-filter-fields">
              <label>
                {t('catalog.rating')}
                <select name="ageRating" defaultValue={params.get('ageRating') ?? ''}>
                  <option value="">{t('catalog.allRatings')}</option>
                  {[
                    ['0', 'G'],
                    ['7', 'PG'],
                    ['13', 'PG-13'],
                    ['17', 'R'],
                    ...(adult ? [['18', 'NC-17']] : []),
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="min-w-0">
                <TagMultiSelect
                  options={tags}
                  loading={tagsStatus === 'loading'}
                  error={tagsStatus === 'error'}
                  defaultValue={params.getAll('tag')}
                />
              </div>
              <label>
                {t('catalog.match')}
                <select name="match" defaultValue={params.get('match') ?? 'all'}>
                  <option value="all">{t('catalog.all')}</option>
                  <option value="any">{t('catalog.any')}</option>
                </select>
              </label>
              <label>
                {t('catalog.sort')}
                <select name="sort" defaultValue={params.get('sort') ?? 'updatedAt'}>
                  <option value="updatedAt">{t('catalog.newest')}</option>
                  <option value="title">{t('catalog.title')}</option>
                </select>
              </label>
              <label>
                {t('catalog.order')}
                <select name="order" defaultValue={params.get('order') ?? 'DESC'}>
                  <option value="DESC">{t('catalog.descending')}</option>
                  <option value="ASC">{t('catalog.ascending')}</option>
                </select>
              </label>
              <label>
                {t('catalog.perPage')}
                <select name="limit" defaultValue={params.get('limit') ?? '10'}>
                  {[10, 25, 50].map((size) => (
                    <option key={size}>{size}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button type="submit" size="sm">
                {t('catalog.apply')}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setParams({})}>
                {t('catalog.clear')}
              </Button>
            </div>
          </form>
        </details>
        {!browse && data && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="catalog-section-title">{t('catalog.allContent')}</h2>
            <p className="text-xs text-streamix-muted">
              {data.pagination.total} {t('catalog.results')}
            </p>
          </div>
        )}
        {data &&
          (data.data.length ? (
            <>
              <div className="catalog-grid">
                {data.data.map((item) => (
                  <button key={item.id} className="catalog-card" onClick={() => choose(item)}>
                    <span className="catalog-card-art">
                      {posterUrl(item.poster) ? (
                        <img
                          src={posterUrl(item.poster)}
                          alt=""
                          loading="lazy"
                          onError={(event) => {
                            event.currentTarget.style.visibility = 'hidden'
                          }}
                        />
                      ) : (
                        <span aria-hidden="true" className="text-4xl">
                          {'▷'}
                        </span>
                      )}
                    </span>
                    <strong>{item.title ?? '—'}</strong>
                    <span className="catalog-card-meta">
                      <span className="catalog-badge mr-2">{item.ageLabel}</span>
                      {item.tags.slice(0, 2).join(' · ')}
                    </span>
                  </button>
                ))}
              </div>
              <nav
                className="mt-8 flex items-center justify-center gap-5"
                aria-label={t('catalog.pagination')}
              >
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={data.pagination.page <= 1}
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    next.set('page', String(data.pagination.page - 1))
                    setParams(next)
                  }}
                >
                  {t('catalog.back')}
                </Button>
                <span className="text-xs text-streamix-muted">
                  {data.pagination.page}
                  {' /'} {data.pagination.pages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={data.pagination.page >= data.pagination.pages}
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    next.set('page', String(data.pagination.page + 1))
                    setParams(next)
                  }}
                >
                  {t('catalog.forward')}
                </Button>
              </nav>
            </>
          ) : (
            <p className="catalog-empty">{t('catalog.noResults')}</p>
          ))}
      </section>
    </CatalogLayout>
  )
}

export default function HomePage() {
  const { state } = useAuth()
  if (state.status !== 'authenticated') return null
  if (isAdministrator(state.user)) return <Navigate to="/admin" replace />
  return <UserCatalog />
}
