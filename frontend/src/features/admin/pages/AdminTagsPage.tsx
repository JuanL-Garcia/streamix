/** Gestiona el listado de etiquetas, su edición y la confirmación de eliminación. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import AdminLayout from '../layouts/AdminLayout'
import Button from '../../../shared/components/Button'
import { supportedLocales } from '../../../i18n/locales'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import { useAuth } from '../../auth/hooks/useAuth'
import { ApiError } from '../../../shared/api/ApiError'
import { useToast } from '../../../shared/notifications/ToastContext'
import ContentModal from '../components/ContentModal'
import SeriesPagination from '../components/SeriesPagination'
import TagEditor from '../components/TagEditor'
import TagBadge from '../components/TagBadge'
import VideoEditIcon from '../components/VideoEditIcon'
import { loadAdminTags, deleteAdminTag } from '../api/tagsAdminApi'
import type { AdminTag } from '../api/tagsAdminApi'

const control =
  'min-h-11 w-full rounded-lg border border-streamix-border bg-streamix-background px-3 !text-sm focus-visible:outline-2 focus-visible:outline-streamix-accent'
function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}
export default function AdminTagsPage() {
  const { locale, t, formatNumber } = useI18n()
  const { privateRequest } = useAuth()
  const notify = useToast()
  const [params, setParams] = useSearchParams()
  const latestQuery = useRef(params)
  useEffect(() => {
    latestQuery.current = params
  }, [params])
  const [catalog, setCatalog] = useState<AdminTag[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [stale, setStale] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [working, setWorking] = useState(false)
  const [pending, setPending] = useState<{ id: number | null } | null>(null)
  const [deleting, setDeleting] = useState<AdminTag | null>(null)
  const [deleteError, setDeleteError] = useState<TranslationKey | null>(null)
  const deletion = useRef<AbortController | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  useEffect(() => () => deletion.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    loadAdminTags(privateRequest, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) {
          setCatalog(rows)
          setLoadFailed(false)
          setStale(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [privateRequest, attempt])
  const search = params.get('q') ?? ''
  const filter = params.get('filter') ?? 'all'
  const sort = params.get('sort') ?? 'es'
  const filtered = useMemo(() => {
    const term = normalize(search.trim())
    const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true })
    return (catalog ?? [])
      .filter(
        (tag) =>
          (!term ||
            [tag.code, ...Object.values(tag.names), ...Object.values(tag.slugs)].some((value) =>
              normalize(value).includes(term),
            )) &&
          (filter === 'complete'
            ? supportedLocales.every((language) => !!tag.names[language.code]?.trim())
            : filter === 'missing'
              ? !tag.names.en?.trim()
              : true),
      )
      .sort(
        (a, b) =>
          collator.compare(
            sort === 'slug' ? (a.slug ?? a.code) : (a.names[sort] ?? ''),
            sort === 'slug' ? (b.slug ?? b.code) : (b.names[sort] ?? ''),
          ) || a.id - b.id,
      )
  }, [catalog, search, filter, sort, locale])
  const pages = Math.ceil(filtered.length / 10)
  const page = Math.max(1, Math.min(pages || 1, Number(params.get('page')) || 1))
  const currentPage = Number.isSafeInteger(page) ? page : 1
  const visible = filtered.slice((currentPage - 1) * 10, currentPage * 10)
  const selected = catalog?.find((tag) => tag.id === selectedId) ?? null
  const blocked = working || loading || loadFailed
  function query(key: string, value: string) {
    const next = new URLSearchParams(latestQuery.current)
    if (value) next.set(key, value)
    else next.delete(key)
    next.set('page', '1')
    latestQuery.current = next
    setParams(next, { replace: true })
  }
  function switchEditor(id: number | null) {
    setSelectedId(id)
    setVersion((value) => value + 1)
    setDirty(false)
    window.requestAnimationFrame(() => {
      if (window.matchMedia('(max-width: 1279px)').matches)
        editorRef.current?.scrollIntoView({ block: 'start' })
      editorRef.current?.focus({ preventScroll: true })
    })
  }
  function choose(id: number | null) {
    if (blocked || (id !== null && id === selectedId)) return
    if (dirty) setPending({ id })
    else switchEditor(id)
  }
  async function synchronized(id: number, signal: AbortSignal) {
    setStale(true)
    const rows = await loadAdminTags(privateRequest, signal)
    if (signal.aborted) return
    if (!rows.some((tag) => tag.id === id))
      throw new Error('Saved tag missing from refreshed catalog')
    setCatalog(rows)
    setStale(false)
    setSelectedId(id)
    setVersion((value) => value + 1)
    setDirty(false)
    query('page', '1')
    notify({ key: 'admin.tagSaved' })
  }
  async function remove() {
    if (!deleting || deletion.current) return
    const controller = new AbortController()
    deletion.current = controller
    setWorking(true)
    setDeleteError(null)
    try {
      await deleteAdminTag(privateRequest, deleting.id, controller.signal)
      if (controller.signal.aborted) return
      setCatalog((previous) => previous?.filter((tag) => tag.id !== deleting.id) ?? null)
      setSelectedId(null)
      setVersion((value) => value + 1)
      setDirty(false)
      setDeleting(null)
      notify({ key: 'admin.tagDeleted' })
      setLoading(true)
      setAttempt((value) => value + 1)
      query('page', '1')
    } catch (caught) {
      if (!controller.signal.aborted) {
        const api = caught instanceof ApiError ? caught : null
        setDeleteError(
          api?.status === 409 || api?.status === 422
            ? 'admin.tagDeleteConflict'
            : api?.status === 403
              ? 'auth.forbidden'
              : 'admin.tagDeleteFailed',
        )
      }
    } finally {
      if (!controller.signal.aborted) setWorking(false)
      if (deletion.current === controller) deletion.current = null
    }
  }
  const english = catalog?.filter((tag) => !!tag.names.en?.trim()).length ?? 0
  return (
    <AdminLayout search={<p className="text-sm text-streamix-muted">{t('admin.tagsTitle')}</p>}>
      <div className="space-y-5">
        <Link
          to="/admin/tags"
          className="inline-flex min-h-11 items-center gap-2 text-sm text-streamix-accent"
        >
          ← {t('admin.content')} / {t('admin.tagsTitle')}
        </Link>
        <header>
          <h1 className="text-3xl font-bold">{t('admin.tagsTitle')}</h1>
          <p className="mt-2 text-streamix-muted">{t('admin.tagsDescription')}</p>
        </header>
        <div className="grid gap-3 sm:grid-cols-3 xl:max-w-3xl">
          {(
            [
              ['admin.tagTotal', catalog?.length],
              ['admin.tagWithEnglish', english],
              ['admin.tagWithoutEnglish', (catalog?.length ?? 0) - english],
            ] as const
          ).map(([label, count]) => (
            <div
              key={label}
              className="rounded-xl border border-streamix-border bg-streamix-panel p-4"
            >
              <p className="text-xs text-streamix-muted">{t(label)}</p>
              <p className="mt-2 text-2xl font-bold">
                {catalog && !loading && !loadFailed && !stale ? formatNumber(count ?? 0) : '—'}
              </p>
            </div>
          ))}
        </div>
        {stale && (
          <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-amber-300">
            <p>{t('admin.tagCatalogStale')}</p>
            <Button
              size="sm"
              variant="secondary"
              disabled={working || loading}
              onClick={() => {
                setLoading(true)
                setAttempt((value) => value + 1)
              }}
            >
              {t('admin.retry')}
            </Button>
          </div>
        )}
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.85fr)_minmax(20rem,1fr)]">
          <section
            aria-label={t('admin.tagsList')}
            className="min-w-0 rounded-xl border border-streamix-border bg-streamix-panel p-4 sm:p-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <TagBadge slug="" />
                {t('admin.tagsList')} {catalog && '(' + formatNumber(catalog.length) + ')'}
              </h2>
              <Button size="sm" disabled={blocked} onClick={() => choose(null)}>
                + {t('admin.tagNew')}
              </Button>
            </div>
            <div className="mb-5 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs sm:col-span-2">
                {t('admin.tagsAdminSearch')}
                <input
                  type="search"
                  disabled={working}
                  value={search}
                  placeholder={t('admin.tagSearchPlaceholder')}
                  onChange={(event) => query('q', event.currentTarget.value)}
                  className={control + ' mt-2'}
                />
              </label>
              <label className="block text-xs">
                {t('admin.tagFilterLabel')}
                <select
                  disabled={working}
                  value={filter}
                  onChange={(event) => query('filter', event.currentTarget.value)}
                  className={control + ' mt-2'}
                >
                  <option value="all">{t('admin.all')}</option>
                  <option value="complete">{t('admin.tagComplete')}</option>
                  <option value="missing">{t('admin.tagWithoutEnglish')}</option>
                </select>
              </label>
              <label className="block text-xs">
                {t('admin.tagSort')}
                <select
                  disabled={working}
                  value={sort}
                  onChange={(event) => query('sort', event.currentTarget.value)}
                  className={control + ' mt-2'}
                >
                  {supportedLocales.map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.label}
                    </option>
                  ))}
                  <option value="slug">{t('admin.tagSlug')}</option>
                </select>
              </label>
            </div>
            {loading ? (
              <p role="status">{t('admin.tagsLoading')}</p>
            ) : loadFailed ? (
              <div role="alert" className="space-y-3">
                <p>{t('admin.tagsLoadFailed')}</p>
                <Button
                  size="sm"
                  onClick={() => {
                    setLoading(true)
                    setAttempt((value) => value + 1)
                  }}
                >
                  {t('admin.retry')}
                </Button>
              </div>
            ) : !visible.length ? (
              <p className="rounded-lg border border-streamix-border p-6 text-center text-streamix-muted">
                {t('admin.tagsAdminEmpty')}
              </p>
            ) : (
              <table className="block w-full text-sm lg:table">
                <caption className="sr-only">{t('admin.tagsList')}</caption>
                <thead className="hidden lg:table-header-group">
                  <tr className="border-b border-streamix-border text-left text-xs text-streamix-muted">
                    {supportedLocales.map((language) => (
                      <th key={language.code} scope="col" className="p-2">
                        {language.label}
                      </th>
                    ))}
                    <th scope="col" className="p-2">
                      {t('admin.tagSlug')}
                    </th>
                    <th scope="col" className="p-2">
                      {t('admin.tagTranslationStatus')}
                    </th>
                    <th scope="col" className="p-2">
                      {t('admin.tagActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="block lg:table-row-group">
                  {visible.map((tag) => (
                    <tr
                      key={tag.id}
                      onClick={() => choose(tag.id)}
                      aria-selected={selectedId === tag.id}
                      className={
                        'mb-3 block rounded-lg border lg:table-row lg:border-x-0 lg:border-t-0 ' +
                        (selectedId === tag.id
                          ? 'border-streamix-accent bg-streamix-primary/15'
                          : 'border-streamix-border')
                      }
                    >
                      {supportedLocales.map((language, index) => (
                        <td
                          key={language.code}
                          className="flex min-w-0 items-center gap-2 p-2 lg:table-cell lg:align-top"
                        >
                          <span className="min-w-16 text-xs text-streamix-muted lg:sr-only">
                            {language.label}
                          </span>
                          {index === 0 && (
                            <span className="mr-2 inline-flex align-middle">
                              <TagBadge slug={tag.code} />
                            </span>
                          )}
                          <span className="break-words [overflow-wrap:anywhere]">
                            {tag.names[language.code] || '—'}
                          </span>
                        </td>
                      ))}
                      <td className="block break-all p-2 text-xs text-streamix-muted lg:table-cell lg:align-top">
                        {tag.slug ?? tag.code}
                      </td>
                      <td className="block p-2 lg:table-cell lg:align-top">
                        <div className="flex flex-wrap gap-2">
                          {supportedLocales.map((language) => (
                            <span
                              key={language.code}
                              title={language.label}
                              className={
                                'text-xs ' +
                                (tag.names[language.code] ? 'text-emerald-400' : 'text-amber-400')
                              }
                            >
                              {language.code.toUpperCase()} {tag.names[language.code] ? '✓' : '○'}
                              <span className="sr-only">
                                {' '}
                                {t(
                                  tag.names[language.code]
                                    ? 'admin.translationComplete'
                                    : 'admin.translationEmpty',
                                )}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="block p-2 lg:table-cell lg:align-top">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={blocked}
                            aria-label={t('admin.tagEdit') + ': ' + (tag.names[locale] ?? tag.code)}
                            onClick={(event) => {
                              event.stopPropagation()
                              choose(tag.id)
                            }}
                            className="grid min-h-10 min-w-10 place-items-center rounded-lg border border-streamix-border text-streamix-accent focus-visible:outline-2 focus-visible:outline-streamix-accent disabled:opacity-40"
                          >
                            <VideoEditIcon name="edit" />
                          </button>
                          <button
                            type="button"
                            disabled={blocked || (dirty && selectedId !== tag.id)}
                            aria-label={
                              t('admin.tagDelete') + ': ' + (tag.names[locale] ?? tag.code)
                            }
                            onClick={(event) => {
                              event.stopPropagation()
                              setDeleteError(null)
                              setDeleting(tag)
                            }}
                            className="grid min-h-10 min-w-10 place-items-center rounded-lg border border-streamix-border text-rose-300 focus-visible:outline-2 focus-visible:outline-streamix-accent disabled:opacity-40"
                          >
                            <VideoEditIcon name="delete" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {!loading && !loadFailed && (
              <>
                <p className="mt-4 text-xs text-streamix-muted">
                  {t('admin.tagResultCount').replace('{count}', formatNumber(filtered.length))}
                </p>
                <SeriesPagination
                  pathname="/admin/tags"
                  ariaLabel={t('admin.tagPagination')}
                  page={currentPage}
                  pages={pages}
                  queryString={params.toString()}
                  onPageChange={(number) => {
                    const next = new URLSearchParams(latestQuery.current)
                    next.set('page', String(number))
                    latestQuery.current = next
                    setParams(next)
                  }}
                />
              </>
            )}
          </section>
          <div
            ref={editorRef}
            tabIndex={-1}
            className="min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-streamix-accent"
          >
            <TagEditor
              key={String(selectedId) + '|' + version}
              tag={selected}
              disabled={blocked}
              onBusy={setWorking}
              onDirty={setDirty}
              onSaved={synchronized}
              onCancel={() => choose(null)}
              onDelete={() => {
                if (selected) {
                  setDeleteError(null)
                  setDeleting(selected)
                }
              }}
            />
          </div>
        </div>
        {pending && (
          <ContentModal title={t('admin.tagDiscardTitle')} onClose={() => setPending(null)}>
            <p className="mb-4 text-sm">{t('admin.tagDiscardHelp')}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="secondary" autoFocus onClick={() => setPending(null)}>
                {t('admin.keepEditing')}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  switchEditor(pending.id)
                  setPending(null)
                }}
              >
                {t('admin.discardChanges')}
              </Button>
            </div>
          </ContentModal>
        )}
        {deleting && (
          <ContentModal
            title={t('admin.tagDelete')}
            busy={working}
            onClose={() => setDeleting(null)}
          >
            <p className="mb-4 break-words">
              {t('admin.tagDeleteConfirm').replace(
                '{name}',
                deleting.names[locale] ?? deleting.code,
              )}
            </p>
            {deleteError && (
              <p role="alert" className="mb-4 text-sm text-rose-300">
                {t(deleteError)}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                size="sm"
                variant="secondary"
                autoFocus
                disabled={working}
                onClick={() => setDeleting(null)}
              >
                {t('admin.seriesCancel')}
              </Button>
              <Button size="sm" disabled={working} onClick={() => void remove()}>
                {t('admin.tagDelete')}
              </Button>
            </div>
          </ContentModal>
        )}
      </div>
    </AdminLayout>
  )
}
