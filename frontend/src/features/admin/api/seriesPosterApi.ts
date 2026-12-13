/** Envía portadas mediante multipart conservando la autenticación y los errores de la API. */
import { ApiError } from '../../../shared/api/ApiError'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'

export async function uploadSeriesPoster(
  request: PrivateRequest,
  seriesId: number,
  file: File,
  signal?: AbortSignal,
): Promise<string> {
  const body = new FormData()
  body.append('poster', file)

  const response = await request<{
    data?: {
      id?: number
      poster?: string
    }
  }>(`/api/series/${seriesId}/poster`, {
    method: 'POST',
    body,
    signal,
  })

  const data = response.data?.data

  if (response.status !== 200 || data?.id !== seriesId || typeof data.poster !== 'string') {
    throw new ApiError({
      kind: 'response',
      status: response.status,
      code: 'INVALID_RESPONSE',
      message: 'Unexpected poster upload response.',
    })
  }

  return data.poster
}
