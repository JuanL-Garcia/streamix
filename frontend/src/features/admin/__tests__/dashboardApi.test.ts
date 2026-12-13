import { describe, expect, it, vi } from 'vitest'
import { loadDashboard } from '../api/dashboardApi'

const valid = { totals: { users: 2, titles: 3, seasons: 5, videos: 12 },
  distribution: [{ ageRating: 0, count: 1 }, { ageRating: 13, count: 2 }] }
describe('Estadísticas del dashboard', () => {
  it('conserva cantidades reales y propaga cancelación', async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: valid } })
    const signal = new AbortController().signal
    expect(await loadDashboard(request, signal)).toEqual(valid)
    expect(request).toHaveBeenCalledExactlyOnceWith('/api/admin/dashboard', { signal })
  })
  it.each([
    { ...valid, totals: { ...valid.totals, users: -1 } },
    { ...valid, totals: { ...valid.totals, videos: 1.5 } },
    { ...valid, distribution: [{ ageRating: 13, count: 2 }] },
    { ...valid, distribution: [{ ageRating: 13, count: 1 }, { ageRating: 13, count: 2 }] },
    { ...valid, distribution: [{ ageRating: 99, count: 3 }] },
    { totals: {} },
  ])('rechaza estadísticas inválidas sin mostrarlas como cero: %j', async data => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data } })
    await expect(loadDashboard(request, new AbortController().signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})
