/** Convierte tiempos entre su representación para el usuario y los segundos usados por la API. */
export function formatVideoTime(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value < 0) return ''
  const seconds = Math.floor(value)
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}
export function parseVideoTime(value: string): number | null {
  if (value === '') return null
  if (!/^\d{2,}:[0-5]\d:[0-5]\d$/.test(value)) return NaN
  const [hours, minutes, seconds] = value.split(':').map(Number)
  const result = hours * 3600 + minutes * 60 + seconds
  return Number.isSafeInteger(result) && result <= 2147483647 ? result : NaN
}
