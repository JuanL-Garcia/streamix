import { test, expect } from '@playwright/test'
import { adminMessages } from '../src/i18n/messages/admin'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5XcAAAAASUVORK5CYII=', 'base64')

for (const locale of ['es', 'en'] as const) {
  test(`crea con póster y reintenta sin duplicar en ${locale}`, async ({ page }) => {
    const a = adminMessages[locale]
    let creates = 0
    let updates = 0
    let uploads = 0
    await page.addInitScript(({ locale }) => {
      sessionStorage.setItem('streamix.authSession', JSON.stringify({
        version: 1, token: 'editor-fixture', expiresAt: Date.now() + 3600_000,
      }))
      localStorage.setItem('streamix.interfaceLocale', locale)
    }, { locale })
    await page.route(url => url.pathname.startsWith('/api/'), async route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.pathname === '/api/me') {
        await route.fulfill({ json: { id: 42, email: 'editor@example.test', roles: ['ROLE_ADMIN'],
          preferences: { interfaceLocale: locale, preferredAudioLocale: null,
            preferredSubtitleLocale: null, subtitlesEnabled: false }, createdAt: null } })
      } else if (url.pathname === '/api/series/73/poster') {
        uploads++
        expect(req.headers()['content-type']).toContain('multipart/form-data; boundary=')
        expect(req.postDataBuffer()?.includes(png)).toBeTruthy()
        await route.fulfill(uploads === 1 ? { status: 500, json: { code: 'UPLOAD_FAILED' } }
          : { json: { data: { id: 73, poster: 'http://localhost/uploads/posters/test.png' } } })
      } else if (req.method() === 'POST' || req.method() === 'PATCH') {
        if (req.method() === 'POST') creates++
        else { updates++; expect(url.pathname).toBe('/api/series/73') }
        expect(url.searchParams.get('locale')).toBe(locale)
        expect(req.postDataJSON()).not.toHaveProperty('poster')
        expect(req.postDataJSON().tags).toEqual([])
        await route.fulfill({ json: { data: { id: 73 } } })
      } else if (url.pathname === '/api/series/73') {
        await route.fulfill({ json: { data: { id: 73, title: 'Serie de prueba', description: '',
          resolvedLocale: locale, tags: [], poster: null, ageRating: 13, isPublished: false } } })
      } else if (url.pathname === '/api/seasons' || url.pathname === '/api/videos') {
        await route.fulfill({ json: { data: [], pagination: { pages: 0 } } })
      } else if (url.pathname === '/api/tags') {
        await route.fulfill({ json: { data: [], pagination: { pages: 0 } } })
      } else if (url.pathname === '/api/series') {
        await route.fulfill({ json: { data: [], pagination: { page: 1, limit: 10, total: 0, pages: 0 } } })
      } else throw new Error('Unexpected request: ' + req.url())
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/series/new')
    await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('Serie de prueba')
    const input = page.getByLabel(a.posterFile, { exact: true })
    await input.setInputFiles({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') })
    await expect(page.getByRole('alert')).toHaveText(a.posterFileInvalid)
    await expect(page.getByRole('button', { name: a.seriesCreate, exact: true })).toBeDisabled()
    await input.setInputFiles({ name: 'poster.png', mimeType: 'image/png', buffer: png })
    await expect(page.getByRole('img', { name: a.posterSelectedPreview })).toHaveAttribute('src', /^blob:/)
    await page.getByRole('button', { name: a.seriesCreate, exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText(a.posterUploadFailed)
    await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('Serie de prueba')
    await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/series\/73\/edit$/)
    await expect(page.getByText(a.seriesSaved, { exact: true })).toBeVisible()
    expect(creates).toBe(1)
    expect(updates).toBe(1)
    expect(uploads).toBe(2)
  })
}

test('edita traducción resuelta y conserva póster y etiquetas sin nueva imagen', async ({ page }) => {
  const a = adminMessages.en
  let uploaded = false
  let saved = false
  await page.addInitScript(() => {
    sessionStorage.setItem('streamix.authSession', JSON.stringify({
      version: 1, token: 'editor-fixture', expiresAt: Date.now() + 3600_000,
    }))
    localStorage.setItem('streamix.interfaceLocale', 'en')
  })
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname === '/api/me') {
      await route.fulfill({ json: { id: 42, email: 'editor@example.test', roles: ['ROLE_ADMIN'],
        preferences: { interfaceLocale: 'en', preferredAudioLocale: null,
          preferredSubtitleLocale: null, subtitlesEnabled: false }, createdAt: null } })
    } else if (url.pathname.endsWith('/poster')) {
      uploaded = true
      await route.fulfill({ status: 500 })
    } else if (req.method() === 'PATCH') {
      expect(url.pathname).toBe('/api/series/73')
      expect(url.searchParams.get('locale')).toBe('es')
      expect(req.postDataJSON()).not.toHaveProperty('poster')
      expect(req.postDataJSON()).not.toHaveProperty('tags')
      saved = true
      await route.fulfill({ json: { data: { id: 73 } } })
    } else if (url.pathname === '/api/series/73') {
      await route.fulfill({ json: { data: { id: 73, title: 'Título español', description: 'Descripción',
        resolvedLocale: 'es', tags: [], poster: null, ageRating: 13, isPublished: false } } })
    } else if (url.pathname === '/api/tags') {
      await route.fulfill({ json: { data: [], pagination: { pages: 0 } } })
    } else {
      await route.fulfill({ json: { data: [], pagination: { page: 1, limit: 10, total: 0, pages: 0 } } })
    }
  })
  await page.goto('/admin/series/73/edit')
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('Título español')
  await page.getByRole('button', { name: a.seriesSave, exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/series\/73\/edit$/)
  await expect(page.getByText(a.seriesSaved, { exact: true })).toBeVisible()
  expect(saved).toBe(true)
  expect(uploaded).toBe(false)
})
