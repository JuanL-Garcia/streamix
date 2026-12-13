import { expect, test, type Page } from '@playwright/test'

async function fixture(page: Page, watched = true, translated = true, episodeDescription = 'Hiraku conoce un mundo lleno de nuevas oportunidades.') {
  const calls: string[] = []
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'detail-fixture', expiresAt: Date.now() + 3600000 }))
    localStorage.setItem('streamix.interfaceLocale', 'es')
  })
  await page.route(url => url.pathname === '/detail-art.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 700"><defs><linearGradient id="g"><stop stop-color="#05263e"/><stop offset="1" stop-color="#247f88"/></linearGradient></defs><path fill="url(#g)" d="M0 0h1600v700H0z"/><circle cx="1200" cy="180" r="110" fill="#c7d9bd" opacity=".7"/><path d="m300 700 500-450 200 250 300-400 300 600" fill="#123c45"/><path d="m600 700 500-200 500 200" fill="#2a6354"/></svg>' }))
  const series = { id: 73, title: 'Farming Life in Another World', description: translated ? 'Tras su muerte, Hiraku recibe una segunda oportunidad en un mundo de fantasía.' : null, poster: '/detail-art.svg', ageLabel: 'PG-13', ageRating: 13, tags: [{ code: 'fantasia', name: 'Fantasía' }, { code: 'comedia', name: 'Comedia' }] }
  const seasons = [
    { id: 101, seasonNumber: 1, name: 'El comienzo', description: translated ? 'En la primera temporada seguimos a Hiraku en sus primeros pasos en este nuevo mundo.' : null, poster: '/detail-art.svg', episodeCount: 10 },
    { id: 102, seasonNumber: 2, name: 'Una nueva vida', description: null, poster: '/detail-art.svg', episodeCount: 3 },
  ]
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const url = new URL(route.request().url()); calls.push(url.pathname + url.search)
    if (url.pathname === '/api/me') return route.fulfill({ json: { id: 42, email: 'detail@example.test', roles: ['ROLE_USER'], createdAt: null, preferences: { interfaceLocale: 'es', preferredAudioLocale: 'ja', preferredSubtitleLocale: 'es', subtitlesEnabled: true, adultContentEnabled: false } } })
    if (url.pathname === '/api/me/catalog/series/73') return route.fulfill({ json: { series, seasons, seasonCount: 2, episodeCount: 13, resume: watched ? { videoPublicId: '00000000-0000-4000-8000-000000000011', seasonId: 102, positionSeconds: 420, completed: false } : null, firstVideoPublicId: '00000000-0000-4000-8000-000000000001' } })
    if (url.pathname.includes('/episodes')) {
      const seasonId = Number(url.pathname.split('/')[7])
      const total = seasonId === 101 ? 10 : 3
      const pageNumber = Number(url.searchParams.get('page') ?? 1)
      const data = Array.from({ length: total }, (_, index) => ({ id: seasonId + index, publicId: '00000000-0000-4000-8000-' + String(index + (seasonId === 102 ? 11 : 1)).padStart(12, '0'), episodeNumber: index + 1, title: 'Episodio de prueba ' + (index + 1), description: translated ? episodeDescription : null, thumbnail: '/detail-art.svg', duration: 1440, positionSeconds: watched && index === 0 ? 420 : 0, completed: false, playbackReady: true, audioLocales: ['ja', 'en'], subtitleLocales: ['es'] })).slice((pageNumber - 1) * 8, pageNumber * 8)
      return route.fulfill({ json: { data, pagination: { page: pageNumber, pages: Math.ceil(total / 8), total, limit: 8 } } })
    }
    if (url.pathname === '/api/tags') return route.fulfill({ json: { data: [], pagination: { pages: 0, total: 0 } } })
    if (url.pathname === '/api/me/catalog') return route.fulfill({ json: { featured: [], continueWatching: [], data: [], adultContentEnabled: false, pagination: { page: 1, pages: 0, total: 0, limit: 10 } } })
    if (url.pathname.startsWith('/api/media/videos/')) return route.fulfill({ status: 503, json: {} })
    return route.fulfill({ status: 404, json: {} })
  })
  return { calls, errors }
}
for (const width of [1440, 390]) {
  test('detalle de serie, selección personal y episodios a ' + width, async ({ page }) => {
    const { calls, errors } = await fixture(page)
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/series/73')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Farming Life in Another World')
    await expect(page.getByRole('button', { name: 'Continuar viendo', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Una nueva vida 3 episodios/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.series-episode')).toHaveCount(3)
    await expect(page.getByRole('heading', { name: 'Acerca de esta temporada' })).toHaveCount(0)
    await page.getByRole('button', { name: /El comienzo 10 episodios/ }).click()
    await expect(page.locator('.series-episode')).toHaveCount(8)
    await expect(page.getByRole('heading', { name: 'Acerca de esta temporada' })).toBeVisible()
    await expect(page.getByLabel('Audio: japonés', { exact: true }).first()).toBeVisible()
    await expect(page.getByLabel('Subtítulos: español', { exact: true }).first()).toBeVisible()
    await page.screenshot({ path: '/tmp/series-detail-' + width + '.png', fullPage: true })
    await page.getByRole('button', { name: 'Ver más episodios', exact: true }).click()
    await expect(page.locator('.series-episode')).toHaveCount(10)
    await expect(page.getByRole('button', { name: 'Ver más episodios', exact: true })).toHaveCount(0)
    await page.getByLabel('Opciones del episodio 1', { exact: true }).click()
    await expect(page.getByRole('button', { name: 'Ver desde el inicio' })).toBeVisible()
    await page.getByRole('button', { name: 'Ver desde el inicio' }).click()
    await expect(page).toHaveURL(/\/watch\/[^?]+\?restart=1$/)
    await expect(page.locator('video')).toBeVisible()
    await expect(page.locator('.catalog-header, .catalog-sidebar')).toHaveCount(0)
    const playerSize = await page.locator('video').boundingBox()
    expect(playerSize?.width).toBe(width)
    expect(playerSize?.height).toBe(1000)
    await page.goBack()
    await expect(page).toHaveURL(/\/series\/73/)
    await page.getByRole('tab', { name: 'Recomendaciones' }).click()
    await expect(page.getByText('Próximamente encontrarás recomendaciones aquí.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Mi lista' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Temporadas', exact: true }).click()
    await page.getByRole('link', { name: 'Fantasía', exact: true }).click()
    await expect(page).toHaveURL(/tag=fantasia/)
    await expect.poll(() => calls.some(path => path.includes('/api/me/catalog?') && path.includes('tags%5B%5D=fantasia'))).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(errors).toEqual([])
  })
}
test('serie sin progreso ni descripciones y búsqueda desde detalle', async ({ page }) => {
  const { calls, errors } = await fixture(page, false, false)
  await page.goto('/series/73')
  await expect(page.getByRole('button', { name: 'Ver serie', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /El comienzo 10 episodios/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.series-detail-description')).toHaveCount(0)
  await expect(page.locator('.series-about')).toHaveCount(0)
  await expect(page.getByLabel('Opciones del episodio 1', { exact: true })).toHaveCount(0)
  await page.getByRole('searchbox').fill('Hiraku')
  await page.getByRole('button', { name: 'Buscar', exact: true }).click()
  await expect(page).toHaveURL(/\/\?search=Hiraku/)
  await expect.poll(() => calls.some(path => path.includes('search=Hiraku'))).toBe(true)
  expect(errors).toEqual([])
})


test('las tarjetas de episodio conservan su contenido al girar una tablet', async ({ page }) => {
  await fixture(page, true, true, 'Hiraku conoce un mundo lleno de nuevas oportunidades. '.repeat(8))
  await page.setViewportSize({ width: 1024, height: 730 })
  await page.goto('/series/73?season=101')
  const cards = page.locator('.series-episode')
  await expect(cards).toHaveCount(8)

  for (const viewport of [{ width: 1024, height: 730 }, { width: 768, height: 914 }]) {
    await page.setViewportSize(viewport)
    await cards.nth(2).scrollIntoViewIfNeeded()
    await expect.poll(() => cards.evaluateAll(rows => {
      const inside = (child: DOMRect, parent: DOMRect) =>
        child.top >= parent.top - 1 && child.bottom <= parent.bottom + 1 &&
        child.left >= parent.left - 1 && child.right <= parent.right + 1
      return rows.flatMap((row, index) => {
        const bounds = row.getBoundingClientRect()
        const parts = row.querySelectorAll('.series-episode-number, .series-episode-thumbnail, .series-episode-copy, .series-episode-badges, .series-episode-actions')
        const problems = Array.from(parts).flatMap(child =>
          inside(child.getBoundingClientRect(), bounds) ? [] : [`${index}: ${child.className}`],
        )
        const previous = rows[index - 1]?.getBoundingClientRect()
        if (previous && previous.bottom > bounds.top) problems.push(`${index}: filas superpuestas`)
        return problems
      })
    }), { message: `Contenido recortado en ${viewport.width} × ${viewport.height}` }).toEqual([])
    const thumbnail = cards.nth(2).locator('.series-episode-thumbnail img')
    await expect.poll(() => thumbnail.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await cards.nth(2).getByRole('button', { name: 'Reproducir: Episodio de prueba 3' }).click({ trial: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
  }
})
