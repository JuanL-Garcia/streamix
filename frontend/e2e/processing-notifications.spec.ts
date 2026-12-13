import { test, expect } from '@playwright/test'

for (const width of [390, 768, 1366]) {
  test(`cola y notificaciones temporales en ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.addInitScript(() => {
      sessionStorage.setItem('streamix.authSession', JSON.stringify({
        version: 1, token: 'queue-fixture', expiresAt: Date.now() + 3600_000,
      }))
      localStorage.setItem('streamix.interfaceLocale', 'es')
    })
    let status = 'running'
    let calls = 0
    await page.route(url => url.pathname.startsWith('/api/'), async route => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/me') await route.fulfill({ json: {
        id: 42, email: 'queue@example.test', roles: ['ROLE_ADMIN'], createdAt: null,
        preferences: { interfaceLocale: 'es', preferredAudioLocale: null,
          preferredSubtitleLocale: null, subtitlesEnabled: false },
      } })
      else if (path === '/api/admin/processing') {
        calls++
        await route.fulfill({ json: { data: [{ id: 'job:1', sourcePublicId: 'source', videoPublicId: 'video',
          filename: 'episodio.mp4', title: 'Episodio de prueba', stage: 'prepare_video', status,
          updatedAt: new Date().toISOString(), attempts: 1, active: status === 'running', seriesId: 73,
        }], pagination: { page: 1, limit: 20, total: 1, pages: 1 } } })
      } else await route.fulfill({ status: 404, json: {} })
    })
    await page.goto('/admin')
    await expect(page.getByText('En proceso', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Episodio de prueba' })).toHaveAttribute('href', '/admin/series/73/edit')
    await expect(page.getByTestId('toast-viewport')).toHaveCount(0)
    status = 'succeeded'
    await expect(page.getByText('Completado', { exact: true })).toBeVisible({ timeout: 9000 })
    const toast = page.getByTestId('toast-viewport')
    await expect(toast).toBeVisible()
    await expect(toast).toContainText('Cambió el estado de procesamiento de Episodio de prueba.')
    const bounds = await toast.boundingBox()
    expect(bounds).not.toBeNull()
    if (width >= 1280) {
      expect(Math.abs(width - bounds!.x - bounds!.width - 16)).toBeLessThan(2)
      expect(Math.abs(850 - bounds!.y - bounds!.height - 16)).toBeLessThan(2)
    } else {
      expect(bounds!.y).toBeCloseTo(16, 0)
      expect(Math.abs(bounds!.x + bounds!.width / 2 - width / 2)).toBeLessThan(2)
    }
    await expect(toast).toHaveCount(0, { timeout: 4500 })
    expect(calls).toBeGreaterThanOrEqual(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}
