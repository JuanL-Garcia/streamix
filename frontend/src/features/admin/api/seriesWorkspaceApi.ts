import { ApiError } from '../../../shared/api/ApiError'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'

export type SeasonItem = {
  id: number
  seriesId: number
  seasonNumber: number
  name: string | null
  description: string | null
  poster: string | null
  isPublished: boolean
  resolvedLocale: string | null
}
export type EpisodeItem = {
  resolvedLocale?: string | null
  id: number
  publicId: string
  seasonId: number
  episodeNumber: number
  title: string | null
  description: string | null
  duration: number
  thumbnail: string | null
  introStart?: number | null
  introEnd?: number | null
  creditsStart?: number | null
  creditsEnd?: number | null
  playbackReady?: boolean
}
export type SeasonTranslation = { locale: string; name: string; description: string }
export type SeasonValues = {
  translations?: SeasonTranslation[]
  poster?: null
  name: string
  description: string
  seasonNumber: number
  isPublished: boolean
}
export type EpisodeValues = {
  translations?: { locale: string; title: string; description: string }[]
  title: string
  description: string
  episodeNumber: number
  duration: number
  introStart?: number | null
  introEnd?: number | null
  creditsStart?: number | null
  creditsEnd?: number | null
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}
function text(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}
function invalid(): never {
  throw new ApiError({ kind: 'response', status: 200, code: 'INVALID_RESPONSE',
    message: 'Unexpected content administration response.' })
}
function season(value: unknown): SeasonItem {
  if (!record(value) || !positive(value.id) || !positive(value.seriesId) ||
    !positive(value.seasonNumber) || !text(value.name) || !text(value.description) ||
    !text(value.poster) || !text(value.resolvedLocale) || typeof value.isPublished !== 'boolean') return invalid()
  return { id: value.id, seriesId: value.seriesId, seasonNumber: value.seasonNumber,
    name: value.name, description: value.description, poster: value.poster,
    resolvedLocale: value.resolvedLocale, isPublished: value.isPublished }
}
function episode(value: unknown): EpisodeItem {
  if (!record(value) || !positive(value.id) || !positive(value.seasonId) ||
    typeof value.publicId !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.publicId) ||
    !positive(value.episodeNumber) || !text(value.title) || !text(value.description) ||
    !text(value.thumbnail) || typeof value.duration !== 'number' ||
    !Number.isSafeInteger(value.duration) || value.duration < 0) return invalid()
  return { id: value.id, publicId: value.publicId, seasonId: value.seasonId,
    episodeNumber: value.episodeNumber, title: value.title, description: value.description,
    thumbnail: value.thumbnail, duration: value.duration,
    resolvedLocale: typeof value.resolvedLocale === 'string' ? value.resolvedLocale : null,
    introStart: typeof value.introStart === 'number' ? value.introStart : null,
    introEnd: typeof value.introEnd === 'number' ? value.introEnd : null,
    creditsStart: typeof value.creditsStart === 'number' ? value.creditsStart : null,
    creditsEnd: typeof value.creditsEnd === 'number' ? value.creditsEnd : null,
    playbackReady: value.playbackReady === true }
}

async function list<T>(
  request: PrivateRequest, path: string, query: URLSearchParams,
  parse: (value: unknown) => T, signal: AbortSignal,
): Promise<T[]> {
  const items: T[] = []
  for (let page = 1; ; page++) {
    query.set('page', String(page))
    query.set('limit', '100')
    const response = await request<unknown>(path + '?' + query.toString(), { signal })
    const body = response.data
    if (!record(body) || !Array.isArray(body.data) || !record(body.pagination) ||
      typeof body.pagination.pages !== 'number' || !Number.isSafeInteger(body.pagination.pages) ||
      body.pagination.pages < 0) return invalid()
    items.push(...body.data.map(parse))
    if (page >= body.pagination.pages) return items
  }
}
export async function listSeasons(
  request: PrivateRequest, seriesId: number, locale: string, signal: AbortSignal,
): Promise<SeasonItem[]> {
  const rows = await list(request, '/api/seasons',
    new URLSearchParams({ seriesId: String(seriesId), locale }), season, signal)
  if (rows.some(row => row.seriesId !== seriesId)) return invalid()
  return rows.sort((a, b) => a.seasonNumber - b.seasonNumber || a.id - b.id)
}
export async function listEpisodes(
  request: PrivateRequest, seasonId: number, locale: string, signal: AbortSignal,
): Promise<EpisodeItem[]> {
  const rows = await list(request, '/api/videos',
    new URLSearchParams({ seasonId: String(seasonId), locale }), episode, signal)
  if (rows.some(row => row.seasonId !== seasonId)) return invalid()
  return rows.sort((a, b) => a.episodeNumber - b.episodeNumber || a.id - b.id)
}
export async function saveSeason(
  request: PrivateRequest, id: number | null, seriesId: number, locale: string,
  values: SeasonValues, signal: AbortSignal,
): Promise<SeasonItem> {
  const response = await request<unknown>(
    '/api/seasons' + (id === null ? '' : '/' + id) + '?locale=' + encodeURIComponent(locale),
    { method: id === null ? 'POST' : 'PATCH', signal,
      body: { seriesId, seasonNumber: values.seasonNumber, isPublished: values.isPublished,
        ...(values.poster === null ? { poster: null } : {}),
        translations: values.translations ?? [{ locale, name: values.name.trim(), description: values.description }] } },
  )
  if (!record(response.data)) return invalid()
  const saved = season(response.data.data)
  if (saved.seriesId !== seriesId || (id !== null && saved.id !== id)) return invalid()
  return saved
}
export async function readSeasonTranslation(
  request: PrivateRequest, id: number, seriesId: number, locale: string, signal: AbortSignal,
): Promise<SeasonItem> {
  const response = await request<unknown>('/api/seasons/' + id + '?locale=' + encodeURIComponent(locale), { signal })
  if (!record(response.data)) return invalid()
  const item = season(response.data.data)
  if (item.id !== id || item.seriesId !== seriesId) return invalid()
  return item
}
export async function uploadSeasonPoster(
  request: PrivateRequest, id: number, file: File, signal: AbortSignal,
): Promise<string> {
  const body = new FormData()
  body.append('poster', file)
  const response = await request<unknown>('/api/seasons/' + id + '/poster', { method: 'POST', body, signal })
  if (!record(response.data) || !record(response.data.data) ||
    response.data.data.id !== id || typeof response.data.data.poster !== 'string') return invalid()
  return response.data.data.poster
}
export async function saveEpisode(
  request: PrivateRequest, id: number | null, seasonId: number, locale: string,
  values: EpisodeValues, file: File | null, signal: AbortSignal,
  options: { preserveProcessingFields?: boolean } = {},
): Promise<EpisodeItem> {
  const response = await request<unknown>(
    '/api/videos' + (id === null ? '' : '/' + id) + '?locale=' + encodeURIComponent(locale),
    { method: id === null ? 'POST' : 'PATCH', signal,
      body: { seasonId,
        ...(values.translations ? {
          // CreateVideoDTO aún exige title directo: se escribe en el idioma primario.
          ...(id === null ? { title: values.title.trim() } : {}),
          translations: values.translations,
        } : { title: values.title.trim(), description: values.description }),
        episodeNumber: values.episodeNumber,
        // No sobrescribir duración/marcadores con un snapshot previo al procesamiento.
        ...(id !== null && options.preserveProcessingFields ? {} : {
          duration: values.duration,
          introStart: values.introStart ?? null, introEnd: values.introEnd ?? null,
          creditsStart: values.creditsStart ?? null, creditsEnd: values.creditsEnd ?? null,
        }),
        // Campo legado obligatorio del DTO. No representa una ruta del equipo del usuario;
        // el original real se almacena exclusivamente mediante VideoSourceStorage.
        ...(file ? { filepath: file.name } : {}) } },
  )
  if (!record(response.data)) return invalid()
  const saved = episode(response.data.data)
  if (saved.seasonId !== seasonId || (id !== null && saved.id !== id)) return invalid()
  return saved
}
export async function readEpisode(
  request: PrivateRequest, id: number, seasonId: number, locale: string, signal: AbortSignal,
): Promise<EpisodeItem> {
  const response = await request<unknown>('/api/videos/' + id + '?locale=' + encodeURIComponent(locale), { signal })
  if (!record(response.data)) return invalid()
  const row = episode(response.data.data)
  if (row.id !== id || row.seasonId !== seasonId) return invalid()
  return row
}
export async function uploadEpisodeSource(
  request: PrivateRequest, publicId: string, file: File, signal: AbortSignal,
): Promise<void> {
  const body = new FormData()
  body.append('file', file)
  const response = await request<unknown>('/api/videos/public/' + publicId + '/sources',
    { method: 'POST', body, signal })
  if (response.status !== 201 || !record(response.data) || !record(response.data.data) ||
    response.data.data.videoPublicId !== publicId || typeof response.data.data.publicId !== 'string') return invalid()
}
