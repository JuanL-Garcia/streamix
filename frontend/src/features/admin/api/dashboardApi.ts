/** Obtiene las estadísticas administrativas y valida la respuesta antes de presentarla. */
import { ApiError } from '../../../shared/api/ApiError'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'

export type DashboardStats = {
  totals: { users: number; titles: number; seasons: number; videos: number }
  distribution: { ageRating: number | null; count: number }[]
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
export async function loadDashboard(
  request: PrivateRequest,
  signal: AbortSignal,
): Promise<DashboardStats> {
  const result = await request<unknown>('/api/admin/dashboard', { signal })
  const value = record(result.data) ? result.data.data : null
  if (
    result.status !== 200 ||
    !record(value) ||
    !record(value.totals) ||
    !['users', 'titles', 'seasons', 'videos'].every((key) =>
      count((value.totals as Record<string, unknown>)[key]),
    ) ||
    !Array.isArray(value.distribution) ||
    !value.distribution.every(
      (group) =>
        record(group) &&
        (group.ageRating === null || [0, 7, 13, 17, 18].includes(group.ageRating as number)) &&
        count(group.count),
    ) ||
    new Set(value.distribution.map((group) => group.ageRating)).size !==
      value.distribution.length ||
    value.distribution.reduce((sum, group) => sum + group.count, 0) !== value.totals.titles
  ) {
    throw new ApiError({
      kind: 'response',
      status: result.status,
      code: 'INVALID_RESPONSE',
      message: 'Unexpected dashboard response.',
    })
  }
  return value as DashboardStats
}
