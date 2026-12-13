import { supportedLocales } from '../../../i18n/locales'
import type { InterfaceLocale } from '../../../i18n/locales'
import { ApiError } from '../../../shared/api/ApiError'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'
import type { SeriesEditorValues } from '../components/SeriesEditorForm'
import { listTagOptions } from './seriesApi'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function invalidResponse(status: number): never {
  throw new ApiError({ kind: 'response', status, code: 'INVALID_RESPONSE',
    message: 'Unexpected series editor response.' })
}
async function readSeries(request: PrivateRequest, id: number, locale: string, signal: AbortSignal) {
  const response = await request<unknown>('/api/series/' + id + '?locale=' + encodeURIComponent(locale), { signal })
  const item = record(response.data) ? response.data.data : null
  if (response.status !== 200 || !record(item) || item.id !== id ||
    !(item.title === null || typeof item.title === 'string') ||
    !(item.description === null || typeof item.description === 'string') ||
    !(item.poster === null || typeof item.poster === 'string') ||
    typeof item.ageRating !== 'number' || ![0, 7, 13, 17, 18].includes(item.ageRating) ||
    typeof item.isPublished !== 'boolean' ||
    !(item.resolvedLocale === null || typeof item.resolvedLocale === 'string') ||
    !Array.isArray(item.tags) || !item.tags.every((tag: unknown) => typeof tag === 'string')) {
    return invalidResponse(response.status)
  }
  return { title: item.title, description: item.description, poster: item.poster,
    ageRating: item.ageRating, isPublished: item.isPublished,
    resolvedLocale: item.resolvedLocale, tags: item.tags as string[] }
}
export async function loadSeriesEditor(
  request: PrivateRequest, id: number, locale: InterfaceLocale, signal: AbortSignal,
): Promise<{ values: SeriesEditorValues; contentLocale: string }> {
  const rows = await Promise.all(supportedLocales.map(async language => ({
    locale: language.code, item: await readSeries(request, id, language.code, signal),
  })))
  const item = rows.find(row => row.locale === locale)!.item
  const options = await listTagOptions(request, locale, signal)
  const tags = item.tags.map(tag => options.find(option => option.code === tag || option.slug === tag)?.code ?? tag)
  return {
    values: { title: item.title ?? '', description: item.description ?? '',
      poster: item.poster ?? '', ageRating: item.ageRating, isPublished: item.isPublished, tags,
      // No convertir el fallback en una traducción del idioma solicitado.
      translations: rows.filter(row => row.item.resolvedLocale === row.locale).map(row => ({
        locale: row.locale, title: row.item.title ?? '', description: row.item.description ?? '',
      })),
    },
    contentLocale: item.resolvedLocale ?? locale,
  }
}
export async function saveSeriesDetails(
  request: PrivateRequest, id: number | null, locale: string,
  values: SeriesEditorValues, signal: AbortSignal,
): Promise<number> {
  const primary = values.translations?.find(row => row.locale === locale) ?? values.translations?.[0]
  const requestLocale = id === null && primary ? primary.locale : locale
  const response = await request<unknown>(
    '/api/series' + (id === null ? '' : '/' + id) + '?locale=' + encodeURIComponent(requestLocale),
    { method: id === null ? 'POST' : 'PATCH', signal,
      body: {
        ...(values.translations ? {
          // CreateSeriesDTO exige title directo en el idioma primario.
          ...(id === null ? { title: primary?.title.trim() ?? values.title.trim() } : {}),
          translations: values.translations,
        } : { title: values.title.trim(), description: values.description }),
        ageRating: values.ageRating, isPublished: values.isPublished,
        ...(values.tags !== undefined ? { tags: values.tags } : {}) } },
  )
  const data = record(response.data) ? response.data.data : null
  if (response.status !== 200 || !record(data) || typeof data.id !== 'number' ||
    !Number.isSafeInteger(data.id) || data.id < 1 || (id !== null && data.id !== id)) {
    return invalidResponse(response.status)
  }
  return data.id
}
