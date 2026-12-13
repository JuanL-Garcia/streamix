import { test, expect, type Page } from '@playwright/test'

async function fixture(page: Page, adult = false) {
  const errors: string[] = []
  const calls: { path: string; method: string; body: unknown }[] = []
  const user = { id: 42, email: 'viewer@example.test', roles: ['ROLE_USER'], createdAt: null,
    preferences: { interfaceLocale: 'es', preferredAudioLocale: 'en', preferredSubtitleLocale: 'es', subtitlesEnabled: true, adultContentEnabled: adult } }
  const series = [
    { id: 1, title: 'Horizonte', description: 'Un viaje hacia lo desconocido. La nueva temporada ya está disponible.', poster: '/test-art/blue.svg', ageLabel: 'PG-13', ageRating: 13, tags: ['ciencia-ficcion'], publishedAt: '2026-10-28' },
    { id: 2, title: 'La última ciudad', description: 'Cada historia tiene un nuevo comienzo.', poster: '/test-art/amber.svg', ageLabel: 'R', ageRating: 17, tags: ['drama'], publishedAt: '2026-10-27' },
    { id: 3, title: 'Mar abierto', description: 'Una aventura más allá del horizonte.', poster: '/test-art/teal.svg', ageLabel: 'G', ageRating: 0, tags: ['aventura'], publishedAt: '2026-10-26' },
    { id: 4, title: 'Medianoche', description: 'Contenido exclusivo para adultos.', poster: '/test-art/red.svg', ageLabel: 'NC-17', ageRating: 18, tags: ['drama'], publishedAt: '2026-10-25' },
  ]
  let fail = false
  await page.addInitScript(() => {
    sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'catalog-fixture', expiresAt: Date.now() + 3600000 }))
    localStorage.setItem('streamix.interfaceLocale', 'es')
  })
  page.on('pageerror', error => errors.push(error.message))
  await page.route(url => url.pathname.startsWith('/test-art/'), route => {
    const color = route.request().url().includes('amber') ? '#ad602a' : route.request().url().includes('teal') ? '#137f8e' : '#164b7b'
    return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 700"><defs><radialGradient id="a"><stop stop-color="${color}"/><stop offset="1" stop-color="#03101e"/></radialGradient></defs><path fill="url(#a)" d="M0 0h1400v700H0z"/><circle cx="1000" cy="300" r="230" fill="none" stroke="${color}" stroke-width="55"/><path d="m400 700 350-370 250 280 220-390 180 480" fill="#03101e"/><circle cx="1100" cy="170" r="65" fill="#a8d5ef" opacity=".4"/></svg>` })
  })
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const req = route.request(); const url = new URL(req.url())
    const body = req.postData() ? req.postDataJSON() : null
    calls.push({ path: url.pathname + url.search, method: req.method(), body })
    if (url.pathname === '/api/me') return route.fulfill({ json: user })
    if (url.pathname === '/api/me/preferences') { Object.assign(user.preferences, body); return route.fulfill({ json: user }) }
    if (url.pathname === '/api/me/sessions') return route.fulfill({ json: { sessions: [] } })
    if (url.pathname === '/api/tags') return route.fulfill({ json: { data: [{ id: 1, code: 'drama', name: 'Drama' }], pagination: { page: 1, pages: 1, total: 1 } } })
    if (url.pathname === '/api/me/catalog') {
      if (fail) return route.fulfill({ status: 503, json: {} })
      const visible = series.filter(item => user.preferences.adultContentEnabled || item.ageRating !== 18)
      const search = url.searchParams.get('search')?.toLowerCase() ?? ''
      const data = visible.filter(item => item.title.toLowerCase().includes(search) && (url.searchParams.get('genre') !== 'adult' || item.ageRating === 18))
      return route.fulfill({ json: { featured: visible.slice(0, 3), data, adultContentEnabled: user.preferences.adultContentEnabled,
        continueWatching: [{ ...visible[0], videoPublicId: '00000000-0000-4000-8000-000000000001', seasonNumber: 2, episodeNumber: 3, positionSeconds: 600, duration: 1800, thumbnail: null }],
        pagination: { page: 1, pages: 1, total: data.length, limit: 10 } } })
    }
    const detailId = url.pathname.match(/^\/api\/me\/catalog\/series\/(\d+)$/)
    if (detailId) {
      const item = series.find(item => item.id === Number(detailId[1]))!
      return route.fulfill({ json: { series: { ...item, tags: item.tags.map(code => ({ code, name: code })) }, seasons: [{ id: 1, seasonNumber: 1, name: 'Primera temporada', description: null, poster: item.poster, episodeCount: 1 }], seasonCount: 1, episodeCount: 1, resume: null, firstVideoPublicId: '00000000-0000-4000-8000-000000000001' } })
    }
    if (/\/api\/me\/catalog\/series\/\d+\/seasons\/\d+\/episodes/.test(url.pathname)) return route.fulfill({ json: { data: [{ id: 1, publicId: '00000000-0000-4000-8000-000000000001', title: 'El comienzo', description: null, thumbnail: null, episodeNumber: 1, duration: 1800, playbackReady: true, positionSeconds: 0, completed: false, audioLocales: [], subtitleLocales: [] }], pagination: { page: 1, pages: 1, total: 1 } } })
    if (url.pathname === '/api/seasons') return route.fulfill({ json: { data: [{ id: 1, seasonNumber: 1, name: 'Primera temporada' }], pagination: { pages: 1 } } })
    if (url.pathname === '/api/videos') return route.fulfill({ json: { data: [{ id: 1, publicId: '00000000-0000-4000-8000-000000000001', title: 'El comienzo', episodeNumber: 1, duration: 1800, playbackReady: true }], pagination: { pages: 1 } } })
    return route.fulfill({ status: 404, json: {} })
  })
  return { errors, calls, setFailure: (value: boolean) => { fail = value } }
}
for (const width of [1440, 390]) {
  test('inicio de usuario, banner, continuar viendo y navegación a ' + width, async ({ page }) => {
    const { errors } = await fixture(page)
    await page.setViewportSize({ width, height: 950 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Horizonte', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Continuar viendo' })).toBeVisible()
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33')
    await expect(page.getByText('Tendencias hoy')).toHaveCount(0)
    await page.getByRole('button', { name: 'Siguiente serie', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'La última ciudad', exact: true })).toBeVisible()
    await page.screenshot({ path: '/tmp/catalog-home-' + width + '.png', fullPage: true })
    await page.getByRole('button', { name: 'Ver serie', exact: true }).click()
    await expect(page).toHaveURL(/\/series\/2$/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('El comienzo', { exact: false })).toBeVisible()
    await page.locator('.series-breadcrumb').getByRole('link', { name: 'Inicio', exact: true }).click()
    if (width < 768) await page.getByRole('button', { name: 'Abrir navegación' }).click()
    await expect(page.getByRole('link', { name: '+18', exact: true })).toHaveCount(0)
    await page.getByRole('link', { name: 'Nuevos lanzamientos', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Nuevos lanzamientos' })).toBeVisible()
    await expect(page.getByText('Medianoche', { exact: true })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(errors).toEqual([])
  })
}
test('búsqueda personalizada y preferencia +18 de la cuenta', async ({ page }) => {
  test.setTimeout(30000)
  const { calls, errors } = await fixture(page)
  await page.goto('/')
  await page.getByRole('searchbox').fill('La última')
  await page.getByRole('button', { name: 'Buscar', exact: true }).click()
  await expect(page.getByText('La última ciudad', { exact: true })).toBeVisible()
  expect(calls.some(call => call.path.includes('search=La+%C3%BAltima'))).toBe(true)
  await page.locator('summary').filter({ hasText: 'Personalizar búsqueda' }).click()
  await page.getByRole('combobox', { name: 'Clasificación', exact: true }).selectOption('17')
  await page.getByRole('button', { name: 'Aplicar filtros' }).click()
  await expect(page).toHaveURL(/ageRating=17/)
  await page.getByLabel('Mi cuenta', { exact: true }).click()
  await page.getByRole('link', { name: 'Administrar cuenta' }).click()
  await page.getByLabel('Permitir contenido +18 (NC-17)').check()
  await page.getByRole('button', { name: 'Guardar preferencia de contenido' }).click()
  await expect(page.getByText('Cambios guardados.')).toBeVisible()
  expect(calls.some(call => call.method === 'PATCH' && JSON.stringify(call.body) === '{"adultContentEnabled":true}')).toBe(true)
  await page.getByRole('link', { name: 'Volver al inicio' }).click()
  await page.getByRole('link', { name: '+18', exact: true }).click()
  await expect(page.getByText('Medianoche', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})
test('error de carga con reintento', async ({ page }) => {
  const fixtureState = await fixture(page)
  fixtureState.setFailure(true)
  await page.goto('/')
  await expect(page.getByRole('alert')).toHaveText('No pudimos cargar el catálogo.')
  fixtureState.setFailure(false)
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Horizonte', exact: true })).toBeVisible()
})
