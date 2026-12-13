import { test, expect } from '@playwright/test'
import { workspaceFixture } from './series-workspace-fixture'

for (const mode of ['new', 'edit'] as const) for (const width of [320, 390, 768, 1366]) {
  test('presentación de serie ' + mode + ' en ' + width, async ({ page }) => {
    const { a, errors, calls } = await workspaceFixture(page)
    await page.setViewportSize({ width, height: 1000 })
    await page.goto(mode === 'new' ? '/admin/series/new' : '/admin/series/73/edit')
    const title = page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })
    await expect(title).toHaveValue(mode === 'new' ? '' : 'Serie de prueba')
    await expect(title).toHaveAttribute('minlength', '3')
    await expect(title).toHaveAttribute('maxlength', '255')
    const info = page.getByRole('heading', { name: a.seasonLanguages, exact: true }).locator('xpath=ancestor::section[1]')
    const poster = page.getByRole('heading', { name: a.seriesPosterHeading, exact: true }).locator('xpath=ancestor::section[1]')
    const infoBounds = await info.boundingBox()
    const posterBounds = await poster.boundingBox()
    if (width >= 1280) {
      expect(posterBounds!.x).toBeGreaterThan(infoBounds!.x + infoBounds!.width)
      expect(Math.abs(infoBounds!.y - posterBounds!.y)).toBeLessThan(3)
    } else expect(posterBounds!.y).toBeGreaterThan(infoBounds!.y + infoBounds!.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true })).toBeDisabled()
    if (mode === 'new') await expect(page.getByRole('button', { name: '+ ' + a.newSeason, exact: true })).toBeDisabled()
    await expect(page.getByRole('heading', { name: a.seriesClassificationHeading })).toBeVisible()
    await expect(page.getByRole('switch', { name: a.seriesPublicationLabel })).not.toBeChecked()
    await page.screenshot({ path: 'test-results/series-visual-' + mode + '-' + width + '.png', fullPage: true })
    expect(calls.some(call => call.method !== 'GET')).toBe(false)
    expect(errors).toEqual([])
  })
}

for (const locale of ['es', 'en'] as const) {
  test('conserva validación, clasificación, publicación y guardado en ' + locale, async ({ page }) => {
    const { a, calls, errors } = await workspaceFixture(page, locale)
    await page.goto('/admin/series/73/edit')
    const title = page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })
    await expect(title).toHaveValue('Serie de prueba')
    await title.fill('ab')
    await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
    expect(calls.some(call => call.method === 'PATCH')).toBe(false)
    await title.fill('  Serie actualizada  ')
    await page.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).fill('Primer párrafo\n\nSegundo párrafo')
    await page.getByRole('combobox', { name: a.ageFilter, exact: true }).selectOption('17')
    await page.getByRole('switch', { name: a.seriesPublicationLabel }).check()
    await page.locator('summary[aria-controls]').click()
    await page.getByRole('checkbox', { name: locale === 'es' ? 'Acción' : 'Action', exact: true }).check()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
    await expect(page.getByText(a.seriesSaved, { exact: true })).toBeVisible()
    const first = calls.find(call => call.method === 'PATCH' && call.path === '/api/series/73')
    expect(first?.body).toMatchObject({ translations: [{ locale, title: 'Serie actualizada', description: 'Primer párrafo\n\nSegundo párrafo' }],
      ageRating: 17, isPublished: true, tags: ['action'] })
    await page.getByRole('switch', { name: a.seriesPublicationLabel }).uncheck()
    await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
    await expect.poll(() => calls.filter(call => call.method === 'PATCH').length).toBe(2)
    const second = calls.filter(call => call.method === 'PATCH')[1].body
    expect(second).toMatchObject({ isPublished: false, ageRating: 17 })
    expect(second).not.toHaveProperty('tags')
    expect(errors).toEqual([])
  })
}
