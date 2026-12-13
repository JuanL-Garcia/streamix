import { test, expect } from '@playwright/test'
import { workspaceFixture } from './series-workspace-fixture'
for (const locale of ['es', 'en'] as const) {
 test('elimina video y temporada seleccionada con confirmación en ' + locale, async ({ page }) => {
  const { a, errors, seasons, episodes } = await workspaceFixture(page, locale)
  seasons.push({ id: 91, seriesId: 73, seasonNumber: 1, name: 'Temporada prueba', description: '', poster: null, isPublished: false, resolvedLocale: locale })
  episodes.push({ id: 81, seasonId: 91, publicId: '11111111-1111-4111-8111-111111111111',
   episodeNumber: 1, title: 'Video prueba', description: '', duration: 60, thumbnail: null })
  const deleted: string[] = []
  await page.route('**/api/seasons/91/deletion-preview?*', route => route.fulfill({ json: { data: {
   id: 91, videoCount: episodes.length, confirmationMessage: locale === 'es' ? 'Advertencia del servidor: eliminar temporada.' : 'Server warning: delete season.',
  } } }))
  await page.route('**/api/videos/81', async route => {
   if (route.request().method() !== 'DELETE') { await route.fallback(); return }
   deleted.push('video'); episodes.splice(0); await route.fulfill({ json: { data: null } })
  })
  await page.route('**/api/seasons/91', async route => {
   if (route.request().method() !== 'DELETE') { await route.fallback(); return }
   deleted.push('season'); seasons.splice(0); await route.fulfill({ json: { data: null } })
  })
  await page.goto('/admin/series/73/edit')
  await page.getByRole('button', { name: a.viewSeason + ': Temporada prueba', exact: true }).click()
  await page.getByRole('button', { name: a.deleteVideoContent + ': Video prueba', exact: true }).click()
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByText(a.deleteVideoConfirm)).toBeVisible()
  await dialog.getByRole('button', { name: a.seriesCancel, exact: true }).click()
  expect(deleted).toEqual([])
  await page.getByRole('button', { name: a.deleteVideoContent + ': Video prueba', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: a.deleteContent, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Video prueba', exact: true })).toHaveCount(0)
  await expect(page.getByText(a.episodesEmpty, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: a.deleteSeasonContent + ': Temporada prueba', exact: true }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Advertencia del servidor|Server warning/)).toBeVisible()
  await dialog.getByRole('button', { name: a.deleteContent, exact: true }).click()
  await expect(page.getByText(a.seasonsEmpty, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true })).toBeDisabled()
  expect(deleted).toEqual(['video', 'season']); expect(errors).toEqual([])
 })
}
test('serie consulta preview y desaparece tras confirmar', async ({ page }) => {
 const { a, errors } = await workspaceFixture(page)
 let removed = false
 await page.route('**/api/series?*', route => route.fulfill({ json: {
  data: removed ? [] : [{ id: 73, title: 'Serie prueba', slug: 'serie', poster: null, tags: [], ageLabel: null, isPublished: false, updatedAt: null }],
  pagination: { page: 1, limit: 10, pages: removed ? 0 : 1, total: removed ? 0 : 1 },
 } }))
 await page.route('**/api/series/73/deletion-preview?*', route => route.fulfill({ json: { data: {
  id: 73, videoCount: 3, seasonCount: 2, confirmationMessage: 'Se eliminarán 2 temporadas y 3 videos de la serie.',
 } } }))
 await page.route('**/api/series/73', async route => {
  if (route.request().method() !== 'DELETE') { await route.fallback(); return }
  removed = true; await route.fulfill({ json: { data: null } })
 })
 await page.goto('/admin/series')
 await page.getByRole('button', { name: a.deleteSeries + ': Serie prueba', exact: true }).click()
 const dialog = page.getByRole('dialog')
 await expect(dialog.getByText('Se eliminarán 2 temporadas y 3 videos de la serie.')).toBeVisible()
 expect(removed).toBe(false)
 await dialog.getByRole('button', { name: a.deleteContent, exact: true }).click()
 await expect(page.getByRole('button', { name: a.deleteSeries + ': Serie prueba', exact: true })).toHaveCount(0)
 expect(removed).toBe(true); expect(errors).toEqual([])
})
