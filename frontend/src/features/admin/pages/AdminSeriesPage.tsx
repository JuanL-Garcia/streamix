import DeleteContentButton from '../components/DeleteContentButton'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import AdminLayout from '../layouts/AdminLayout'
import Button from '../../../shared/components/Button'
import { ApiError } from '../../../shared/api/ApiError'
import { useI18n } from '../../../i18n/useI18n'
import { useAuth } from '../../auth/hooks/useAuth'
import SeriesSearch from '../components/SeriesSearch'
import SeriesPagination from '../components/SeriesPagination'
import TagMultiSelect from '../components/TagMultiSelect'
import {
    listSeries,
    listTagOptions,
    normalizeSeriesQuery,
    pageSizes,
    seriesListUrl,
} from '../api/seriesApi'
import type {
    SeriesItem,
    SeriesPage,
    TagOption,
} from '../api/seriesApi'

type ListResult = {
    key: string
    data: SeriesPage | null
    error: boolean
    forbidden: boolean
}

const controlClass =
    'min-h-11 w-full min-w-0 rounded-xl border border-streamix-border ' +
    'bg-streamix-background px-3 py-2 text-sm ' +
    'focus-visible:outline-2 focus-visible:outline-streamix-accent'

function SeriesIdentity({ item }: { item: SeriesItem }) {
    const { t } = useI18n()
    const title = item.title || t('admin.seriesUntitled')
    const poster = item.poster && /^https?:\/\//i.test(item.poster)
        ? item.poster
        : null

    return (
        <div className='flex min-w-0 items-center gap-3'>
            <div aria-hidden='true' className='relative grid h-16 w-12 shrink-0 place-items-center
                overflow-hidden rounded-lg bg-streamix-panel-soft'>
                <span className='text-streamix-accent'>▶</span>

                {poster && (
                    <img src={poster} alt='' loading='lazy' referrerPolicy='no-referrer'
                        className='absolute inset-0 h-full w-full object-cover'
                        onError={(event) => {event.currentTarget.hidden = true}} />
                )}
            </div>

            <div className='min-w-0'>
                <p className='break-words font-semibold'>{title}</p>
                {item.slug && (
                    <p className='mt-1 break-all text-xs text-streamix-muted'>{item.slug}</p>
                )}
            </div>
        </div>
    )
}

function PendingActions({ item, onDeleted }: { item: SeriesItem; onDeleted: () => void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const title = item.title || t('admin.seriesUntitled')

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => navigate('/admin/series/' + item.id + '/edit')}
        aria-label={`${t('admin.editSeries')}: ${title}`}
      >
        {/*t('admin.editSeries')*/}
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="blue"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
        >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </Button>

      <DeleteContentButton kind="series" id={item.id} name={title} onDeleted={onDeleted} />
    </div>
  )
}

export default function AdminSeriesPage(){
    const navigate = useNavigate()
    const { locale, t, formatDate, formatNumber } = useI18n()
    const { privateRequest } = useAuth()
    const [searchParams, setSearchParams] = useSearchParams()
    const [attempt, setAttempt] = useState(0)

    const queryString = normalizeSeriesQuery(searchParams).toString()
    const query = new URLSearchParams(queryString)
    const url = seriesListUrl(queryString, locale)
    const requestKey = `${url}|${attempt}`

    const [result, setResult] = useState<ListResult>({
        key: '',
        data: null,
        error: false,
        forbidden: false,
    })

    const [tagResult, setTagResult] = useState<{
    locale: string
    items: TagOption[]
    error: boolean
  }>({ locale: '', items: [], error: false })

  useEffect(() => {
    const controller = new AbortController()

    listSeries(privateRequest, url, controller.signal).then(
      data => {
        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            data,
            error: false,
            forbidden: false,
          })
        }
      },
      error => {
        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            data: null,
            error: true,
            forbidden: error instanceof ApiError && error.status === 403,
          })
        }
      },
    )

    return () => controller.abort()
  }, [privateRequest, url, requestKey])

  useEffect(() => {
    const controller = new AbortController()

    listTagOptions(privateRequest, locale, controller.signal).then(
      items => {
        if (!controller.signal.aborted) {
          setTagResult({ locale, items, error: false })
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setTagResult({ locale, items: [], error: true })
        }
      },
    )

    return () => controller.abort()
  }, [privateRequest, locale])

  const loading = result.key !== requestKey
  const data = loading ? null : result.data
  const tags = tagResult.locale === locale ? tagResult.items : []
  const tagError = tagResult.locale === locale && tagResult.error

  const selectedTags = query.getAll('tag')

  // Conserva los códigos seleccionados aunque las opciones estén
 // cargando, fallen o una etiqueta ya no esté disponible.
  const filterTags = [
    ...tags,
    ...selectedTags
      .filter(code => !tags.some(tag => tag.code === code))
      .map(code => ({ code, name: code })),
    ]

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    // Incluye el input del encabezado asociado mediante form="...".
    const form = new FormData(event.currentTarget)
    const next = new URLSearchParams()

    for (const name of ['search', 'isPublished', 'ageRating', 'limit']) {
      const value = String(form.get(name) ?? '')
      if (value) next.set(name, value)
    }

    for (const value of form.getAll('tag')) {
      if (typeof value === 'string') {
        next.append('tag', value)
      }
    }

    const [sort, order] = String(form.get('sorting')).split(':')

    next.set('match', form.has('strict') ? 'all' : 'any')
    next.set('sort', sort)
    next.set('order', order)
    next.set('page', '1')

    setSearchParams(normalizeSeriesQuery(next))
  }

  function goToPage(page: number) {
    const next = new URLSearchParams(queryString)
    next.set('page', String(page))
    setSearchParams(next)
  }

  /**
   * Symfony devuelve una fecha sin zona horaria.
   * Mostramos su día de calendario, sin interpretarla como UTC.
   */
  function updatedDate(value: string | null): string {
    const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/)

    if (!match) return '—'

    return formatDate(
      new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12),
      { dateStyle: 'medium' },
    )
  }

  function publication(item: SeriesItem) {
    return (
      <span
        className={[
          'inline-flex rounded-full border px-3 py-1 text-xs',
          item.isPublished
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : 'border-streamix-border bg-streamix-panel-soft text-streamix-muted',
        ].join(' ')}
      >
        {t(item.isPublished ? 'admin.published' : 'admin.unpublished')}
      </span>
    )
  }

  return (
    <AdminLayout
        search = {
            <SeriesSearch key={queryString} formId='admin-series-filters'
                defaultValue={query.get('search') ?? ''} />
        }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-sm text-streamix-muted">
              {t('admin.content')} / {t('admin.series')}
            </p>
            <h1 className="text-3xl font-bold">{t('admin.series')}</h1>
            <p className="mt-2 text-streamix-muted">
              {t('admin.seriesDescription')}
            </p>
          </div>

          <Button onClick={() => navigate('/admin/series/new')}>{t('admin.newSeries')}</Button>
        </div>



        <form
          id='admin-series-filters'
          key={queryString}
          onSubmit={applyFilters}
          className="grid min-w-0 gap-4 rounded-2xl border
            border-streamix-border bg-streamix-panel p-5
            sm:grid-cols-2 xl:grid-cols-4 [&>label]:min-w-0"
        >

          <TagMultiSelect
            options={filterTags}
            defaultValue={selectedTags}
            loading={tagResult.locale !== locale}
            error={tagError}
          />

          <label className="text-sm">
            <span className="mb-2 block">{t('admin.ageFilter')}</span>
            <select
              name="ageRating"
              defaultValue={query.get('ageRating') ?? ''}
              className={controlClass}
            >
              <option value="">{t('admin.all')}</option>
              <option value="0">G</option>
              <option value="7">PG</option>
              <option value="13">PG-13</option>
              <option value="17">R</option>
              <option value="18">NC-17</option>
            </select>
          </label>

          <label className="text-sm">
            <span className="mb-2 block">{t('admin.publicationFilter')}</span>
            <select
              name="isPublished"
              defaultValue={query.get('isPublished') ?? ''}
              className={controlClass}
            >
              <option value="">{t('admin.all')}</option>
              <option value="1">{t('admin.published')}</option>
              <option value="0">{t('admin.unpublished')}</option>
            </select>
          </label>

          <div aria-hidden="true" className="hidden xl:block" />

          <label className="text-sm">
            <span className="mb-2 block">{t('admin.sortFilter')}</span>
            <select
              name="sorting"
              defaultValue={`${query.get('sort')}:${query.get('order')}`}
              className={controlClass}
            >
              <option value="updatedAt:DESC">{t('admin.updatedNewest')}</option>
              <option value="updatedAt:ASC">{t('admin.updatedOldest')}</option>
              <option value="title:ASC">{t('admin.titleAscending')}</option>
              <option value="title:DESC">{t('admin.titleDescending')}</option>
            </select>
          </label>

          <label className="text-sm">
            <span className="mb-2 block">{t('admin.pageSize')}</span>
            <select
              name="limit"
              defaultValue={query.get('limit')!}
              className={controlClass}
            >
              {pageSizes.map(size => (
                <option key={size} value={size}>
                  {formatNumber(size)}
                </option>
              ))}
            </select>
          </label>

          <div className="flex min-h-11 items-center gap-2 self-end">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                role="switch"
                name="strict"
                defaultChecked={query.get('match') !== 'any'}
                className="peer sr-only"
              />
              <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full
                border border-streamix-border bg-streamix-background
                after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4
                after:rounded-full after:bg-white peer-checked:bg-streamix-primary
                peer-checked:after:translate-x-5
                peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2
                peer-focus-visible:outline-streamix-accent" />
              <span>{t('admin.strictSearch')}</span>
            </label>
            <span className="group relative">
              <button type="button" aria-label={t('admin.strictSearchHelpLabel')}
                aria-describedby="strict-search-help"
                className="grid h-7 w-7 place-items-center rounded-full border
                  border-streamix-border text-sm text-streamix-muted
                  focus-visible:outline-2 focus-visible:outline-streamix-accent">?</button>
              <span id="strict-search-help" role="tooltip"
                className="invisible absolute bottom-full right-0 z-40 mb-2 w-56
                  max-w-[70vw] rounded-xl border border-streamix-border
                  bg-streamix-background p-3 text-sm shadow-lg
                  group-hover:visible group-focus-within:visible">
                {t('admin.strictSearchHelp')}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="submit" size="sm">
              {t('admin.applyFilters')}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSearchParams({})}
            >
              {t('admin.clearFilters')}
            </Button>
          </div>
        </form>

        {tagError && (
          <p role="status" className="text-sm text-streamix-muted">
            {t('admin.tagLoadFailed')}
          </p>
        )}

        <section
          aria-label={t('admin.series')}
          aria-busy={loading}
          className="min-w-0"
        >
          {loading ? (
            <p role="status">{t('admin.seriesLoading')}</p>
          ) : result.error ? (
            <div role="alert" className="space-y-4">
              <p>
                {t(result.forbidden
                  ? 'auth.forbidden'
                  : 'admin.seriesLoadFailed')}
              </p>
              <Button
                variant="secondary"
                onClick={() => setAttempt(value => value + 1)}
              >
                {t('admin.retry')}
              </Button>
            </div>
          ) : data && (
            <>
              <p role="status" className="mb-4 text-sm text-streamix-muted">
                {t('admin.seriesCount')
                  .replace('{shown}', formatNumber(data.data.length))
                  .replace('{total}', formatNumber(data.pagination.total))}
              </p>

              {data.data.length === 0 ? (
                <p className="rounded-xl border border-streamix-border p-6">
                  {t('admin.seriesEmpty')}
                </p>
              ) : (
                <>
                  <div className="space-y-4 lg:hidden">
                    {data.data.map(item => (
                      <article
                        key={item.id}
                        className="space-y-4 rounded-2xl border
                          border-streamix-border bg-streamix-panel p-4"
                      >
                        <SeriesIdentity item={item} />

                        <div className="flex flex-wrap items-center gap-3">
                          {publication(item)}
                          <span className="text-sm text-streamix-muted">
                            {item.ageLabel ?? '—'}
                          </span>
                        </div>

                        <p className="break-words text-sm text-streamix-muted">
                          {item.tags.join(' · ') || '—'}
                        </p>

                        <p className="text-sm text-streamix-muted">
                          {t('admin.updatedColumn')}: {updatedDate(item.updatedAt)}
                        </p>

                        <PendingActions item={item} onDeleted={() => setAttempt(value => value + 1)} />
                      </article>
                    ))}
                  </div>

                  <div className="hidden overflow-x-auto rounded-2xl
                    border border-streamix-border lg:block">
                    <table className="w-full text-start text-sm">
                      <caption className="sr-only">{t('admin.series')}</caption>

                      <thead className="bg-streamix-panel-soft">
                        <tr>
                          {[
                            t('admin.series'),
                            t('admin.tagFilter'),
                            t('admin.ageFilter'),
                            t('admin.publicationFilter'),
                            t('admin.updatedColumn'),
                            t('admin.actionsColumn'),
                          ].map(label => (
                            <th key={label} scope="col" className="p-4 text-start">
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-streamix-border">
                        {data.data.map(item => (
                          <tr key={item.id} className="bg-streamix-panel"
                              onClick={() => navigate('/admin/series/' + item.id + '/edit')}
                              aria-label={`${t('admin.editSeries')}: ${item.title}`}
                          >
                            <td className="max-w-72 p-4">
                              <SeriesIdentity item={item} />
                            </td>
                            <td className="max-w-48 break-words p-4 text-streamix-muted">
                              {item.tags.join(' · ') || '—'}
                            </td>
                            <td className="p-4">{item.ageLabel ?? '—'}</td>
                            <td className="p-4">{publication(item)}</td>
                            <td className="p-4">{updatedDate(item.updatedAt)}</td>
                            <td className="p-4"><PendingActions item={item} onDeleted={() => setAttempt(value => value + 1)} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <SeriesPagination
                page={data.pagination.page}
                pages={data.pagination.pages}
                queryString={queryString}
                onPageChange={goToPage}
              />
            </>
          )}
        </section>
      </div>
    </AdminLayout>
  )
}
