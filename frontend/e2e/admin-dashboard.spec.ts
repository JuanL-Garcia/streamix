import { test, expect } from '@playwright/test'
import { adminMessages } from '../src/i18n/messages/admin'
import { commonMessages } from '../src/i18n/messages/common'

// Presentación administrativa: sesión/API simuladas. No crea administradores reales.
for (const locale of ['es', 'en'] as const) {
  for (const width of [320, 390, 768, 1366]) {
    test(`dashboard administrativo ${locale} ${width}: modal, foco, cuenta e idioma`, async ({ page }, testInfo) => {
      const a = adminMessages[locale]
      const c = commonMessages[locale]
      const other = locale === 'es' ? 'en' : 'es'
      const apiCalls: string[] = []
      const errors: string[] = []
      let storedLocale: string = locale
      page.on('pageerror', error => errors.push(error.message))
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(({ initialLocale }) => {
        sessionStorage.setItem('streamix.authSession', JSON.stringify({
          version: 1, token: 'browser-admin-fixture', expiresAt: Date.now() + 3600_000,
        }))
        localStorage.setItem('streamix.interfaceLocale', initialLocale)
      }, { initialLocale: locale })
      await page.route(url => url.pathname.startsWith('/api/'), async route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        apiCalls.push(`${request.method()} ${path}`)
        if (path === '/api/logout' && request.method() === 'POST') {
          await route.fulfill({ status: 204 })
          return
        }
        if (path === '/api/me/preferences' && request.method() === 'PATCH') {
          expect(request.postDataJSON()).toEqual({ interfaceLocale: other })
          storedLocale = other
        } else if (path !== '/api/me' || request.method() !== 'GET') {
          throw new Error(`Solicitud no prevista en la maquetación: ${request.method()} ${path}`)
        }
        await route.fulfill({ json: {
          id: 42, email: 'admin-layout@example.test', roles: ['ROLE_ADMIN'],
          preferences: { interfaceLocale: storedLocale, preferredAudioLocale: null,
            preferredSubtitleLocale: null, subtitlesEnabled: false }, createdAt: null,
        } })
      })
      await page.goto('/admin')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(a.welcome)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy()
      await expect(page.getByRole('searchbox', { name: a.search })).toBeDisabled()
      for (const title of [a.totalUsers, a.totalTitles, a.totalSeasons, a.totalVideos]) {
        await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
      }
      await page.screenshot({ path: testInfo.outputPath(`dashboard-${locale}-${width}.png`), fullPage: true })
      const opener = page.getByRole('button', { name: a.openNavigation, exact: true })
      const dialog = page.getByRole('dialog', { name: a.navigation })
      if (width < 1024) {
        await opener.focus()
        await page.keyboard.press('Enter')
        await expect(dialog).toBeVisible()
        const closer = dialog.getByRole('button', { name: a.closeNavigation, exact: true })
        await expect(closer).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('link', { name: a.dashboard, exact: true })).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('button', { name: c.signOut, exact: true })).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await expect(dialog.getByRole('link', { name: a.dashboard, exact: true })).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await expect(closer).toBeFocused()
        await page.screenshot({ path: testInfo.outputPath(`navigation-${locale}-${width}.png`), fullPage: true })
        await page.keyboard.press('Escape')
        await expect(dialog).not.toBeVisible()
        await expect(opener).toBeFocused()
        await opener.click()
        await closer.click()
        await expect(dialog).not.toBeVisible()
        await expect(opener).toBeFocused()
        await opener.click()
        await dialog.getByRole('link', { name: a.dashboard, exact: true }).click()
        await expect(dialog).not.toBeVisible()
        await opener.click()
        const box = await page.locator('dialog').boundingBox()
        expect(box).not.toBeNull()
        await page.mouse.click(box!.x + box!.width + 8, 100)
        await expect(dialog).not.toBeVisible()
        await expect(opener).toBeFocused()
        await opener.click()
        await page.setViewportSize({ width: 1366, height: 900 })
        await expect(dialog).not.toBeVisible()
        await page.setViewportSize({ width, height: 844 })
      } else {
        await expect(opener).not.toBeVisible()
        await expect(page.getByRole('navigation', { name: a.navigation })).toBeVisible()
      }
      const summary = page.locator('summary')
      await summary.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('combobox', { name: c.language })).toBeVisible()
      await expect(page.getByRole('button', { name: `${a.editAccount} · ${c.comingSoon}`, exact: true })).toBeDisabled()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('combobox')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(page.locator('details')).not.toHaveAttribute('open')
      await expect(summary).toBeFocused()
      await page.keyboard.press('Enter')
      await page.getByRole('combobox').selectOption(other)
      await expect(page.locator('html')).toHaveAttribute('lang', other)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(adminMessages[other].welcome)
      await expect(page.getByRole('combobox')).toBeEnabled()
      const accountBox = await page.locator('details > div').boundingBox()
      expect(accountBox).not.toBeNull()
      expect(accountBox!.x).toBeGreaterThanOrEqual(0)
      expect(accountBox!.x + accountBox!.width).toBeLessThanOrEqual(width)
      await page.screenshot({ path: testInfo.outputPath(`account-${other}-${width}.png`), fullPage: true })
      await page.getByRole('combobox').focus()
      await page.keyboard.press('Tab')
      await expect(page.locator('details')).not.toHaveAttribute('open')
      if (width < 1024) {
        await page.getByRole('button', { name: adminMessages[other].openNavigation, exact: true }).click()
      }
      await page.getByRole('button', { name: commonMessages[other].signOut, exact: true }).click()
      await expect(page).toHaveURL(/\/login$/)
      expect(apiCalls.filter(call => call.startsWith('PATCH'))).toEqual(['PATCH /api/me/preferences'])
      expect(apiCalls.filter(call => call.startsWith('POST'))).toEqual(['POST /api/logout'])
      expect(errors).toEqual([])
    })
  }
}
