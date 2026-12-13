/** Consulta el impacto de una eliminación y envía la confirmación al backend autenticado. */
import type { PrivateRequest } from '../../auth/types/privateRequest.types'
import { ApiError } from '../../../shared/api/ApiError'
export type ContentKind = 'series' | 'seasons' | 'videos'
function invalid(): never {
  throw new ApiError({
    kind: 'response',
    status: 200,
    code: 'INVALID_RESPONSE',
    message: 'Invalid deletion response.',
  })
}
export async function deletionWarning(
  request: PrivateRequest,
  kind: Exclude<ContentKind, 'videos'>,
  id: number,
  locale: string,
  signal: AbortSignal,
) {
  const response = await request<unknown>(
    '/api/' + kind + '/' + id + '/deletion-preview?locale=' + encodeURIComponent(locale),
    { signal },
  )
  const body = response.data as {
    data?: {
      id?: unknown
      confirmationMessage?: unknown
      videoCount?: unknown
      seasonCount?: unknown
    }
  } | null
  const data = body?.data
  if (
    response.status !== 200 ||
    !data ||
    data.id !== id ||
    typeof data.confirmationMessage !== 'string' ||
    !data.confirmationMessage.trim() ||
    !Number.isSafeInteger(data.videoCount) ||
    Number(data.videoCount) < 0 ||
    (kind === 'series' && (!Number.isSafeInteger(data.seasonCount) || Number(data.seasonCount) < 0))
  )
    return invalid()
  return data.confirmationMessage
}
export async function deleteContent(
  request: PrivateRequest,
  kind: ContentKind,
  id: number,
  signal: AbortSignal,
) {
  const response = await request('/api/' + kind + '/' + id, { method: 'DELETE', signal })
  if (response.status !== 200 && response.status !== 204) return invalid()
}
