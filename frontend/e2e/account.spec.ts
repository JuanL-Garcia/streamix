import { test, expect } from '@playwright/test'

for (const width of [1366, 390]) {
  test('administrar cuenta: navegación, preferencias y sesiones a ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const user = { id: 1, email: 'account@example.test', roles: ['ROLE_USER'], createdAt: null, preferences: {
      interfaceLocale: 'es', preferredAudioLocale: 'ja', preferredSubtitleLocale: 'es', subtitlesEnabled: false,
    } }
    await page.addInitScript(() => {
      sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'e2e-only', expiresAt: Date.now() + 3600000 }))
      localStorage.setItem('streamix.interfaceLocale', 'es')
    })
    let revoked = false
    await page.route(url => url.pathname.startsWith('/api/'), async route => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/me') return route.fulfill({ json: user })
      if (path === '/api/me/preferences') {
        user.preferences = { ...user.preferences, ...route.request().postDataJSON() }
        return route.fulfill({ json: user })
      }
      if (path === '/api/me/sessions') return route.fulfill({ json: { sessions: [
        { id: 1, deviceName: 'Chrome · Windows', isCurrent: true, userAgent: 'Chrome', ipAddress: '127.0.0.1', lastActivity: '2026-10-28T12:00:00Z' },
        ...(!revoked ? [{ id: 2, deviceName: 'Televisor', isCurrent: false, platform: 'Android TV', ipAddress: '192.168.1.20', lastActivity: '2026-10-28T11:00:00Z' }] : []),
      ] } })
      if (path === '/api/me/sessions/2') { revoked = true; return route.fulfill({ json: { code: 'SESSION_REVOKED' } }) }
      return route.fulfill({ status: 404, json: {} })
    })
    await page.goto('/')
    await page.getByLabel('Mi cuenta', { exact: true }).click()
    await page.getByRole('link', { name: 'Administrar cuenta' }).click()
    await expect(page).toHaveURL(/\/account$/)
    await expect(page.getByRole('heading', { name: 'Administrar cuenta' })).toBeVisible()
    await page.getByLabel('Idioma de audio').selectOption('en')
    await page.getByLabel('Subtítulos habilitados').check()
    await page.getByRole('button', { name: 'Guardar preferencias' }).click()
    await expect(page.getByText('Cambios guardados.')).toBeVisible()
    await page.screenshot({ path: '/tmp/account-' + width + '.png', fullPage: true })
    await page.getByRole('button', { name: 'Cerrar sesión en este dispositivo', exact: true }).click()
    await expect(page.getByText('Televisor', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Este dispositivo', { exact: false })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}
