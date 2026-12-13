import { test, expect } from '@playwright/test'
import { adminMessages } from '../src/i18n/messages/admin'

for (const locale of ['es', 'en'] as const) {
  for (const width of [390, 1366]) {
    test(`etiquetas desplegables ${locale} ${width}`, async ({ page }, testInfo) => {
      const a = adminMessages[locale]
      const queries: URLSearchParams[] = []
      await page.setViewportSize({ width, height: 900 })
      await page.addInitScript(({ locale }) => {
        sessionStorage.setItem('streamix.authSession', JSON.stringify({
          version: 1, token: 'tag-ui-fixture', expiresAt: Date.now() + 3600_000,
        }))
        localStorage.setItem('streamix.interfaceLocale', locale)
      }, { locale })
      await page.route(url => url.pathname.startsWith('/api/'), async route => {
        const url = new URL(route.request().url())
        if (url.pathname === '/api/me') {
          await route.fulfill({ json: { id: 42, email: 'tags@example.test', roles: ['ROLE_ADMIN'],
            preferences: { interfaceLocale: locale, preferredAudioLocale: null,
              preferredSubtitleLocale: null, subtitlesEnabled: false }, createdAt: null } })
        } else if (url.pathname === '/api/tags') {
          await route.fulfill({ json: { data: [
            { code: 'documentary', name: locale === 'es' ? 'Documental' : 'Documentary' },
            { code: 'culture', name: locale === 'es' ? 'Cultura' : 'Culture' },
          ], pagination: { page: 1, limit: 100, total: 2, pages: 1 } } })
        } else if (url.pathname === '/api/series') {
          queries.push(url.searchParams)
          await route.fulfill({ json: { data: [], pagination: { page: 1, limit: 10, total: 0, pages: 0 } } })
        } else throw new Error(`Unexpected API call: ${url.pathname}`)
      })
      await page.goto('/admin/series')
      await expect(page.getByText(a.seriesEmpty, { exact: true })).toBeVisible()
      await expect(page.getByRole('searchbox')).toHaveCount(1)
      const search = page.getByRole('searchbox', { name: a.seriesSearch })
      const searchButton = page.getByRole('button', { name: a.searchSubmit, exact: true })
      await expect(search).toBeEnabled()
      await expect(searchButton.locator('svg')).toHaveCount(1)
      await expect(searchButton).toHaveText('')
      await search.fill('test')
      await searchButton.click()
      await expect.poll(() => queries.at(-1)?.get('search')).toBe('test')
      await expect(search).toHaveValue('test')
      const inputBox = await search.boundingBox()
      const buttonBox = await searchButton.boundingBox()
      expect(buttonBox!.x).toBeGreaterThanOrEqual(inputBox!.x)
      expect(buttonBox!.x + buttonBox!.width).toBeLessThanOrEqual(inputBox!.x + inputBox!.width + 1)
      const trigger = page.locator('summary[aria-controls]')
      await expect(trigger).toHaveText(a.all)
      await trigger.focus()
      await page.keyboard.press('Enter')
      const group = page.getByRole('group', { name: a.tagFilter, exact: true })
      const one = group.getByRole('checkbox', { name: locale === 'es' ? 'Documental' : 'Documentary', exact: true })
      const two = group.getByRole('checkbox', { name: locale === 'es' ? 'Cultura' : 'Culture', exact: true })
      const tagSearch = group.getByRole('searchbox', { name: a.tagSearch })
      await tagSearch.fill('doc')
      await expect(two).not.toBeVisible()
      await one.check()
      await tagSearch.fill('')
      await page.keyboard.press('Escape')
      await expect(trigger).toHaveText(locale === 'es' ? 'Documental' : 'Documentary')
      await expect(trigger).toBeFocused()
      await trigger.click()
      await two.check()
      await page.keyboard.press('Escape')
      await expect(trigger).toHaveText(a.tagsSelected.replace('{count}', '2'))
      expect(queries.every(query => query.getAll('tags[]').length === 0)).toBeTruthy()
      await page.getByRole('button', { name: a.applyFilters, exact: true }).click()
      await expect.poll(() => queries.at(-1)?.getAll('tags[]')).toEqual(['culture', 'documentary'])
      expect(queries.at(-1)?.getAll('tags[]')).toEqual(['culture', 'documentary'])
      expect(queries.at(-1)?.get('match')).toBe('all')
      await expect(trigger).toHaveText(a.tagsSelected.replace('{count}', '2'))
      const strict = page.getByRole('switch', { name: a.strictSearch, exact: true })
      await expect(strict).toBeChecked()
      await expect(page.getByRole('radio')).toHaveCount(0)
      const help = page.getByRole('button', { name: a.strictSearchHelpLabel })
      await help.focus()
      await expect(page.getByRole('tooltip')).toBeVisible()
      await expect(page.getByRole('tooltip')).toHaveText(a.strictSearchHelp)
      await page.getByText(a.strictSearch, { exact: true }).click()
      await expect(strict).not.toBeChecked()
      await page.getByRole('button', { name: a.applyFilters, exact: true }).click()
      await expect.poll(() => queries.at(-1)?.get('match')).toBe('any')
      await expect(strict).not.toBeChecked()
      await trigger.click()
      const box = await group.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
      await page.screenshot({ path: testInfo.outputPath(`tags-open-${locale}-${width}.png`), fullPage: true })
      await page.getByRole('heading', { level: 1, name: a.series }).click()
      await expect(group).not.toBeVisible()
      await page.screenshot({ path: testInfo.outputPath(`tags-closed-${locale}-${width}.png`), fullPage: true })
      await page.getByRole('button', { name: a.clearFilters, exact: true }).click()
      await expect(trigger).toHaveText(a.all)
    })
  }
}
