import { test, expect } from '@playwright/test'
import { adminMessages } from '../src/i18n/messages/admin'

for (const width of [320, 768, 1366]) {
  test('resumen real, gráfica y actualización en ' + width + 'px', async ({ page }) => {
    const locale = width === 768 ? 'en' : 'es'
    const a = adminMessages[locale]
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(({ locale }) => {
      sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1,
        token: 'dashboard-fixture', expiresAt: Date.now() + 3600_000 }))
      localStorage.setItem('streamix.interfaceLocale', locale)
    }, { locale })
    let videos = 25
    let fail = false
    await page.route(url => url.pathname.startsWith('/api/'), async route => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/me') await route.fulfill({ json: { id: 42, email: 'dashboard@example.test',
        roles: ['ROLE_ADMIN'], createdAt: null, preferences: { interfaceLocale: locale,
          preferredAudioLocale: null, preferredSubtitleLocale: null, subtitlesEnabled: false } } })
      else if (path === '/api/admin/dashboard') {
        expect(route.request().headers().authorization).toBe('Bearer dashboard-fixture')
        await route.fulfill(fail ? { status: 503, json: {} } : { json: { data: {
          totals: { users: 12482, titles: 4, seasons: 7, videos },
          distribution: [{ ageRating: 0, count: 1 }, { ageRating: 7, count: 0 },
            { ageRating: 13, count: 3 }, { ageRating: 17, count: 0 }, { ageRating: 18, count: 0 }],
        } } })
      } else if (path === '/api/admin/processing') await route.fulfill({ json: {
        data: [], pagination: { page: 1, limit: 20, total: 0, pages: 0 },
      } })
      else throw new Error('Unexpected request: ' + path)
    })
    await page.goto('/admin')
    const card = page.getByRole('heading', { name: a.totalVideos, exact: true }).locator('..')
    await expect(card.getByText('25', { exact: true })).toBeVisible()
    await expect(page.getByRole('img', { name: a.ageDistributionChart })).toBeVisible()
    const region = page.getByRole('region', { name: a.distribution, exact: true })
    await expect(region.getByText('PG-13', { exact: true })).toBeVisible()
    await expect(region.getByText(/75/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    videos = 26
    await page.getByRole('button', { name: a.refreshDashboard }).click()
    await expect(card.getByText('26', { exact: true })).toBeVisible()
    fail = true
    await page.getByRole('button', { name: a.refreshDashboard }).click()
    await expect(page.getByRole('alert')).toHaveText(a.statsLoadFailed)
    await expect(card.getByText('26', { exact: true })).toBeVisible()
    await expect(page.getByText(a.processingEmpty, { exact: true })).toBeVisible()
  })
}
