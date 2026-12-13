import { test, expect } from '@playwright/test'
import { videoEditorFixture } from './video-editor-fixture'
test('upload survives closing its modal and navigating to the dashboard', async ({ page }) => {
  const { a, video, errors } = await videoEditorFixture(page)
  let finish!: () => void
  const pending = new Promise<void>(resolve => { finish = resolve })
  let posted = false
  await page.route('**/api/videos?*', async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    await route.fulfill({ json: { data: { ...video, id: 82, title: 'Background movie', episodeNumber: 2, duration: 0, resolvedLocale: 'es', playbackReady: false } } })
  })
  await page.route('**/api/videos/public/*/sources', async route => {
    posted = true
    await pending
    await route.fulfill({ status: 201, json: { data: { publicId: '22222222-2222-4222-8222-222222222222', videoPublicId: video.publicId } } })
  })
  await page.route('**/api/admin/dashboard', route => route.fulfill({ json: { data: { totals: { users: 1, titles: 1, seasons: 1, videos: 1 }, distribution: [] } } }))
  await page.route(url => url.pathname === '/api/admin/processing', route => route.fulfill({ json: { data: [], pagination: { page: 1, pages: 0, total: 0, limit: 20 } } }))
  await page.goto('/admin/series/73/edit')
  await page.getByRole('button', { name: a.viewSeason + ': Season' }).click()
  await page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true }).click()
  const modal = page.getByRole('dialog', { name: a.uploadVideo })
  await modal.getByRole('textbox', { name: a.videoTitle }).fill('Background movie')
  await modal.getByLabel(a.videoFile, { exact: true }).setInputFiles({ name: 'movie.mp4', mimeType: 'video/mp4', buffer: Buffer.from('synthetic video upload') })
  await modal.getByRole('button', { name: a.uploadVideo, exact: true }).click()
  await expect(modal).not.toBeVisible()
  await expect.poll(() => posted).toBe(true)
  await page.getByRole('link', { name: a.dashboard, exact: true }).click()
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByText('Subidas de video', { exact: false })).toBeVisible()
  await expect(page.getByText('Subida confirmada. El procesamiento continúa en el servidor.')).toHaveCount(0)
  finish()
  await expect(page.getByText('Subida confirmada. El procesamiento continúa en el servidor.')).toBeVisible()
  expect(errors).toEqual([])
})
