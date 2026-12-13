/** Valida los rangos de intro y créditos antes de enviarlos al servidor. */
import type { EpisodeValues } from '../api/seriesWorkspaceApi'
export const markerFields = ['introStart', 'introEnd', 'creditsStart', 'creditsEnd'] as const
export type MarkerField = (typeof markerFields)[number]
export function markersValid(values: EpisodeValues): boolean {
  for (const part of ['intro', 'credits'] as const) {
    const start = values[`${part}Start`] ?? null
    const end = values[`${part}End`] ?? null
    if ((start === null) !== (end === null)) return false
    if (
      start !== null &&
      end !== null &&
      (!Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        end <= start ||
        (values.duration > 0 && end > values.duration))
    )
      return false
  }
  return (
    values.introEnd == null || values.creditsStart == null || values.creditsStart >= values.introEnd
  )
}
