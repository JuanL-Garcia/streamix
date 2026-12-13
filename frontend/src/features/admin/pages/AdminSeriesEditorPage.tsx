/** Coordina serie, temporadas y episodios con los estados de carga y edición. */
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import AdminLayout from '../layouts/AdminLayout'
import SeriesEditorForm from '../components/SeriesEditorForm'
import type { SeriesEditorValues } from '../components/SeriesEditorForm'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import { useAuth } from '../../auth/hooks/useAuth'
import { ApiError } from '../../../shared/api/ApiError'
import { loadSeriesEditor, saveSeriesDetails } from '../api/seriesEditorApi'
import { uploadSeriesPoster } from '../api/seriesPosterApi'
import Button from '../../../shared/components/Button'
import SeriesSeasonsPanel from '../components/SeriesSeasonsPanel'
import { useToast } from '../../../shared/notifications/ToastContext'

const emptyValues: SeriesEditorValues = {
  title: '',
  description: '',
  poster: '',
  ageRating: 13,
  isPublished: false,
  tags: [],
}

function Editor({ seriesId }: { seriesId: string | undefined }) {
  const { locale, t } = useI18n()
  const { privateRequest } = useAuth()
  const navigate = useNavigate()
  const notify = useToast()
  const [requestedLocale] = useState(locale)
  const parsedId = seriesId === undefined ? null : Number(seriesId)
  const invalidId =
    seriesId !== undefined && (!/^[1-9]\d*$/.test(seriesId) || !Number.isSafeInteger(parsedId))
  const savedId = useRef(parsedId)
  const [persistedId, setPersistedId] = useState(parsedId)
  const activeSave = useRef<AbortController | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{
    attempt: number
    values: SeriesEditorValues
    contentLocale: string
  } | null>(null)
  const [loadError, setLoadError] = useState<{ attempt: number; key: TranslationKey } | null>(null)
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null)
  const [fields, setFields] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(
    () => () => {
      activeSave.current?.abort()
    },
    [],
  )

  useEffect(() => {
    if (parsedId === null || invalidId) return
    const controller = new AbortController()
    loadSeriesEditor(privateRequest, parsedId, requestedLocale, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setLoaded({ ...result, attempt })
      },
      (error) => {
        if (!controller.signal.aborted)
          setLoadError({
            attempt,
            key:
              error instanceof ApiError && error.status === 404
                ? 'admin.seriesNotFound'
                : error instanceof ApiError && error.status === 403
                  ? 'auth.forbidden'
                  : 'admin.seriesLoadFailed',
          })
      },
    )
    return () => controller.abort()
  }, [parsedId, invalidId, requestedLocale, privateRequest, attempt])

  const contentLocale = loaded?.contentLocale ?? requestedLocale
  const loading = parsedId !== null && loaded?.attempt !== attempt

  async function save(values: SeriesEditorValues, poster: File | null) {
    if (activeSave.current || invalidId || loading) return
    if (values.title.trim().length < 3) {
      setFields(['title'])
      setErrorKey('admin.seriesValidationFailed')
      return
    }
    const controller = new AbortController()
    activeSave.current = controller
    setSaving(true)
    setErrorKey(null)
    setFields([])
    let detailsSaved = false
    try {
      savedId.current = await saveSeriesDetails(
        privateRequest,
        savedId.current,
        contentLocale,
        values,
        controller.signal,
      )
      detailsSaved = true
      if (controller.signal.aborted) return
      setPersistedId(savedId.current)
      const posterUrl = poster
        ? await uploadSeriesPoster(privateRequest, savedId.current, poster, controller.signal)
        : values.poster
      if (!controller.signal.aborted) {
        notify({ key: 'admin.seriesSaved' })
        if (!seriesId)
          navigate('/admin/series/' + savedId.current + '/edit', {
            replace: true,
          })
        return { ...values, poster: posterUrl }
      }
    } catch (error) {
      if (controller.signal.aborted) return
      const apiError = error instanceof ApiError ? error : null
      setFields(Object.keys(apiError?.fieldErrors ?? {}))
      setErrorKey(
        apiError?.code === 'POSTER_INVALID'
          ? 'admin.posterFileInvalid'
          : detailsSaved
            ? 'admin.posterUploadFailed'
            : apiError?.status === 403
              ? 'auth.forbidden'
              : apiError?.status === 404
                ? 'admin.seriesNotFound'
                : apiError?.status === 422 || apiError?.status === 400
                  ? 'admin.seriesValidationFailed'
                  : 'admin.seriesSaveFailed',
      )
    } finally {
      if (!controller.signal.aborted) setSaving(false)
      if (activeSave.current === controller) activeSave.current = null
    }
  }

  return (
    <AdminLayout>
      <div className="space-y-4">
        <Link
          to="/admin/series"
          className="inline-flex min-h-11 items-center gap-2
          text-sm text-streamix-accent focus-visible:outline-2 focus-visible:outline-streamix-accent"
        >
          <span aria-hidden="true">←</span>
          {t('admin.content')} / {t('admin.series')}
        </Link>
        <header>
          <h1 className="text-3xl font-bold">
            {t(seriesId ? 'admin.editSeriesTitle' : 'admin.newSeries')}
          </h1>
          <p className="mt-2 text-streamix-muted">
            {t(seriesId ? 'admin.seriesEditorDescription' : 'admin.seriesCreateVisualDescription')}
          </p>
        </header>
        {invalidId ? (
          <p role="alert">{t('admin.seriesNotFound')}</p>
        ) : loadError?.attempt === attempt && loading ? (
          <div role="alert" className="space-y-3">
            <p>{t(loadError.key)}</p>
            <Button size="sm" onClick={() => setAttempt((value) => value + 1)}>
              {t('admin.retry')}
            </Button>
          </div>
        ) : loading ? (
          <p role="status">{t('admin.seriesLoading')}</p>
        ) : (
          <>
            {errorKey && (
              <p role="alert" className="rounded-xl border border-rose-400 p-4 text-rose-300">
                {t(errorKey)}
              </p>
            )}
            <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <SeriesEditorForm
                key={attempt}
                mode={persistedId !== null ? 'edit' : 'create'}
                contentLocale={contentLocale}
                initialValues={loaded?.values ?? emptyValues}
                saving={saving}
                fieldErrors={Object.fromEntries(
                  fields.map((field) => [
                    field,
                    t(field === 'poster' ? 'admin.posterFileInvalid' : 'admin.seriesFieldInvalid'),
                  ]),
                )}
                onSave={save}
              />
              <SeriesSeasonsPanel
                seriesPoster={loaded?.values.poster}
                seriesTitle={loaded?.values.title}
                key={persistedId ?? 'new'}
                seriesId={persistedId}
                locale={contentLocale}
                busy={saving}
              />
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  )
}

export default function AdminSeriesEditorPage() {
  const { seriesId } = useParams()
  return <Editor key={seriesId ?? 'new'} seriesId={seriesId} />
}
