/** Genera los enlaces de paginación manteniendo los parámetros de búsqueda existentes. */
export type PaginationItem = number | 'gap'

export function paginationItems(current: number, total: number): PaginationItem[] {
  if (!Number.isSafeInteger(total) || total < 1) return []

  const page = Math.min(Math.max(1, current), total)

  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }

  let candidates: number[]

  if (page <= 4) {
    candidates = [1, 2, 3, 4, 5, total]
  } else if (page >= total - 3) {
    candidates = [1, total - 4, total - 3, total - 2, total - 1, total]
  } else {
    candidates = [1, page - 1, page, page + 1, total]
  }

  const result: PaginationItem[] = []

  for (const candidate of candidates) {
    const previous = result.at(-1)

    if (typeof previous === 'number') {
      if (candidate - previous === 2) {
        result.push(previous + 1)
      } else if (candidate - previous > 2) {
        result.push('gap')
      }
    }

    result.push(candidate)
  }

  return result
}
