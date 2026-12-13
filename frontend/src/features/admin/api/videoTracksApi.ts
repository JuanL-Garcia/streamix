/** Consulta y modifica pistas de una fuente y permite cargar subtítulos externos. */
import type { PrivateRequest } from '../../auth/types/privateRequest.types'
import { ApiError } from '../../../shared/api/ApiError'
export type VideoTrack = {
  id: number
  sourceId: number
  type: 'audio' | 'subtitle'
  locale: string
  label: string | null
  isDefault: boolean
  isForced: boolean
  codec: string | null
  origin: 'embedded' | 'external'
  trackIndex: number | null
  processingStatus: string
  processingError: string | null
}
export type TrackValues = { locale: string; label: string; isDefault: boolean; isForced: boolean }
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
function invalid(): never {
  throw new ApiError({
    kind: 'response',
    status: 200,
    code: 'INVALID_RESPONSE',
    message: 'Unexpected media track response.',
  })
}
function track(value: unknown): VideoTrack {
  if (
    !record(value) ||
    !Number.isSafeInteger(value.id) ||
    Number(value.id) <= 0 ||
    !Number.isSafeInteger(value.sourceId) ||
    !['audio', 'subtitle'].includes(String(value.type)) ||
    !['embedded', 'external'].includes(String(value.origin)) ||
    !(typeof value.locale === 'string' || value.locale === null) ||
    !(typeof value.label === 'string' || value.label === null) ||
    typeof value.isDefault !== 'boolean' ||
    typeof value.isForced !== 'boolean' ||
    !(typeof value.codec === 'string' || value.codec === null) ||
    !(value.trackIndex === null || Number.isSafeInteger(value.trackIndex)) ||
    typeof value.processingStatus !== 'string' ||
    !(value.processingError === null || typeof value.processingError === 'string')
  )
    return invalid()
  return {
    id: value.id as number,
    sourceId: value.sourceId as number,
    type: value.type as VideoTrack['type'],
    locale: value.locale ?? 'und',
    label: value.label,
    isDefault: value.isDefault,
    isForced: value.isForced,
    codec: value.codec,
    origin: value.origin as VideoTrack['origin'],
    trackIndex: value.trackIndex as number | null,
    processingStatus: value.processingStatus,
    processingError: value.processingError,
  }
}
export async function loadVideoSource(
  request: PrivateRequest,
  publicId: string,
  signal: AbortSignal,
): Promise<string> {
  const result = await request<unknown>('/api/media/videos/' + publicId, { signal })
  const data = record(result.data) && record(result.data.data) ? result.data.data : null
  if (
    !data ||
    data.videoPublicId !== publicId ||
    typeof data.sourcePublicId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      data.sourcePublicId,
    )
  )
    return invalid()
  return data.sourcePublicId
}
export async function listVideoTracks(
  request: PrivateRequest,
  source: string,
  signal: AbortSignal,
): Promise<VideoTrack[]> {
  const result = await request<unknown>('/api/video-sources/' + source + '/tracks', { signal })
  if (!record(result.data) || !Array.isArray(result.data.data)) return invalid()
  return result.data.data.map(track)
}
export async function saveVideoTrack(
  request: PrivateRequest,
  source: string,
  id: number,
  values: TrackValues,
  signal: AbortSignal,
) {
  const result = await request<unknown>('/api/video-sources/' + source + '/tracks/' + id, {
    method: 'PATCH',
    signal,
    body: values,
  })
  if (!record(result.data)) return invalid()
  const saved = track(result.data.data)
  if (saved.id !== id) return invalid()
  return saved
}
export async function uploadVideoSubtitle(
  request: PrivateRequest,
  source: string,
  values: TrackValues,
  file: File,
  signal: AbortSignal,
) {
  const body = new FormData()
  body.append('file', file)
  for (const [field, value] of Object.entries(values)) body.append(field, String(value))
  const result = await request<unknown>('/api/video-sources/' + source + '/subtitles', {
    method: 'POST',
    body,
    signal,
  })
  if (result.status !== 201 || !record(result.data)) return invalid()
  return track(result.data.data)
}
export async function validSubtitleFile(file: File): Promise<boolean> {
  if (file.size === 0 || file.size > 5 * 1024 ** 2 || !/\.(srt|vtt)$/i.test(file.name)) return false
  try {
    const content = new TextDecoder('utf-8', { fatal: true })
      .decode(await file.arrayBuffer())
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
    if (content.includes('\0')) return false
    return /\.vtt$/i.test(file.name)
      ? /^WEBVTT(?:[ \t][^\n]*)?(?:\n|$)/.test(content)
      : /^\d{2,}:\d{2}:\d{2},\d{3}[ \t]+-->[ \t]+\d{2,}:\d{2}:\d{2},\d{3}/m.test(content)
  } catch {
    return false
  }
}
