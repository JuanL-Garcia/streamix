import { test, expect } from '@playwright/test'
import { workspaceFixture } from './series-workspace-fixture'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=', 'base64')
for (const locale of ['es', 'en'] as const) {
  test('crea y recarga ambos idiomas de la serie en ' + locale, async ({ page }) => {
    const { a, calls, errors } = await workspaceFixture(page, locale)
    await page.setViewportSize({ width: locale === 'es' ? 390 : 1366, height: 1000 })
    await page.goto('/admin/series/new')
    await page.getByRole('tab', { name: /Español/ }).click()
    await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('Nombre español')
    await page.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).fill('Párrafo uno\n\nPárrafo dos')
    await page.getByRole('tab', { name: /English/ }).click()
    await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('')
    await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('English name')
    await page.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).fill('English description')
    await page.getByRole('tab', { name: /Español/ }).click()
    await expect(page.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true })).toHaveValue('Párrafo uno\n\nPárrafo dos')
    await page.getByRole('tab', { name: /Español/ }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: /English/ })).toBeFocused()
    await page.screenshot({ path: 'test-results/series-translations-' + locale + '.png', fullPage: true })
    await page.getByRole('button', { name: a.seriesCreate, exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/series\/73\/edit$/)
    await expect(page.getByRole('button', { name: '+ ' + a.newSeason, exact: true })).toBeEnabled()
    await page.getByRole('tab', { name: /English/ }).click()
    await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('English name')
    await page.getByRole('tab', { name: /Español/ }).click()
    await expect(page.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true })).toHaveValue('Párrafo uno\n\nPárrafo dos')
    const body = calls.find(call => call.method === 'POST')?.body
    expect(body).toMatchObject({ translations: [
      { locale: 'es', title: 'Nombre español', description: 'Párrafo uno\n\nPárrafo dos' },
      { locale: 'en', title: 'English name', description: 'English description' },
    ] })
    expect(errors).toEqual([])
  })
}
test('crea solo inglés sin generar una traducción falsa al español', async ({ page }) => {
  const { a, calls, seriesTranslations } = await workspaceFixture(page)
  const queryLanguages: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.pathname === '/api/series' && request.method() === 'POST') queryLanguages.push(url.searchParams.get('locale')!)
  })
  await page.goto('/admin/series/new')
  await page.getByRole('tab', { name: /English/ }).click()
  await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('English only')
  await page.getByRole('button', { name: a.seriesCreate, exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/series\/73\/edit$/)
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('English only')
  expect(queryLanguages).toEqual(['en'])
  expect(calls.find(call => call.method === 'POST')?.body).toMatchObject({ title: 'English only',
    translations: [{ locale: 'en', title: 'English only', description: '' }] })
  expect(seriesTranslations.es).toBeUndefined()
  await page.getByRole('tab', { name: /Español/ }).click()
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('')
})
test('edita un idioma por vez, conserva inglés y los idiomas no configurados', async ({ page }) => {
  const { a, calls, seriesTranslations, errors } = await workspaceFixture(page)
  seriesTranslations.ja = { title: '日本語', description: '日本語の説明' }
  await page.goto('/admin/series/73/edit')
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('Serie de prueba')
  await page.getByRole('tab', { name: /English/ }).click()
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('')
  await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('New English')
  await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
  await expect.poll(() => calls.filter(call => call.method === 'PATCH').length).toBe(1)
  await page.getByRole('tab', { name: /Español/ }).click()
  await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('Español actualizado')
  await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
  await expect.poll(() => calls.filter(call => call.method === 'PATCH').length).toBe(2)
  const changes = calls.filter(call => call.method === 'PATCH').map(call => call.body)
  expect(changes[0]).toMatchObject({ translations: [{ locale: 'en', title: 'New English', description: '' }] })
  expect(changes[1]).toMatchObject({ translations: [{ locale: 'es', title: 'Español actualizado', description: 'Descripción' }] })
  for (const change of changes) {
    expect(change).not.toHaveProperty('title')
    expect(change).not.toHaveProperty('description')
    expect(change).not.toHaveProperty('tags')
  }
  expect(seriesTranslations.en.title).toBe('New English')
  expect(seriesTranslations.ja.title).toBe('日本語')
  expect(errors).toEqual([])
})
test('bloquea descripciones sin título, títulos cortos y el vaciado de traducciones existentes', async ({ page }) => {
  const { a, calls, seriesTranslations } = await workspaceFixture(page)
  seriesTranslations.en = { title: 'English name', description: '' }
  await page.goto('/admin/series/73/edit')
  await page.getByRole('tab', { name: /English/ }).click()
  await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).clear()
  await page.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).fill('Sin título')
  await page.getByRole('tab', { name: /Español/ }).click()
  await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText(a.seriesTranslationsInvalid)
  await page.getByRole('tab', { name: /English/ }).click()
  await page.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).clear()
  await page.getByRole('tab', { name: /Español/ }).click()
  await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
  expect(calls.some(call => call.method === 'PATCH')).toBe(false)
  await page.getByRole('tab', { name: /English/ }).click()
  await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('ab')
  await page.getByRole('tab', { name: /Español/ }).click()
  await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
  expect(calls.some(call => call.method === 'PATCH')).toBe(false)
})
test('fallo al cargar un idioma muestra reintento y bloquea toda edición', async ({ page }) => {
  const { a, calls } = await workspaceFixture(page)
  let fail = true
  await page.route('**/api/series/73?*', async route => {
    if (fail && new URL(route.request().url()).searchParams.get('locale') === 'en') {
      await route.fulfill({ status: 503, json: {} }); return
    }
    await route.fallback()
  })
  await page.goto('/admin/series/73/edit')
  await expect(page.getByRole('alert')).toContainText(a.seriesLoadFailed)
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveCount(0)
  expect(calls.some(call => call.method === 'PATCH')).toBe(false)
  fail = false
  await page.getByRole('button', { name: a.retry, exact: true }).click()
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('Serie de prueba')
})
test('conserva los dos borradores y el ID al reintentar un póster fallido', async ({ page }) => {
  const { a, calls, seriesTranslations } = await workspaceFixture(page)
  let uploads = 0
  await page.route('**/api/series/73/poster', async route => {
    if (++uploads === 1) { await route.fulfill({ status: 503, json: {} }); return }
    await route.fulfill({ json: { data: { id: 73, poster: 'http://localhost/poster.png' } } })
  })
  await page.goto('/admin/series/new')
  await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('Título español')
  await page.getByRole('tab', { name: /English/ }).click()
  await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('English title')
  await page.getByLabel(a.posterFile, { exact: true }).setInputFiles({ name: 'poster.png', mimeType: 'image/png', buffer: png })
  await page.getByRole('button', { name: a.seriesCreate, exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText(a.posterUploadFailed)
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('English title')
  await page.getByRole('tab', { name: /Español/ }).click()
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('Título español')
  await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/series\/73\/edit$/)
  expect(calls.filter(call => call.method === 'POST' && call.path === '/api/series')).toHaveLength(1)
  expect(calls.filter(call => call.method === 'PATCH' && call.path === '/api/series/73')).toHaveLength(1)
  expect(uploads).toBe(2)
  expect(seriesTranslations.es.title).toBe('Título español')
  expect(seriesTranslations.en.title).toBe('English title')
})
