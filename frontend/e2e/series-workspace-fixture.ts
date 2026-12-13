import type { Page } from '@playwright/test'
import { adminMessages } from '../src/i18n/messages/admin'

export async function workspaceFixture(page: Page, locale: 'es' | 'en' = 'es', extraTags = 0) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('crash', () => errors.push('Browser page crashed'))
  const a = adminMessages[locale]
  const calls: { method: string; path: string; body: unknown }[] = []
  const series = { id: 73, title: 'Serie de prueba', description: 'Descripción',
    resolvedLocale: locale, poster: null, ageRating: 13, isPublished: false, tags: [] as string[] }
  const seriesTranslations: Record<string, { title: string; description: string }> = {
    [locale]: { title: series.title, description: series.description },
  }
  const seasons: Record<string, unknown>[] = []
  const translations: Record<string, { name: string; description: string }> = {}
  const episodes: Record<string, unknown>[] = []
  const videoTranslations: Record<string, { title: string; description: string }> = {}
  await page.addInitScript(({ locale }) => {
    sessionStorage.setItem('streamix.authSession', JSON.stringify({
      version: 1, token: 'workspace-fixture', expiresAt: Date.now() + 3600_000,
    }))
    localStorage.setItem('streamix.interfaceLocale', locale)
  }, { locale })
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const req = route.request()
    const url = new URL(req.url())
    const method = req.method()
    const body = req.headers()['content-type']?.includes('application/json') ? req.postDataJSON() : null
    calls.push({ method, path: url.pathname, body })
    if (url.pathname === '/api/me') {
      await route.fulfill({ json: { id: 42, email: 'workspace@example.test', roles: ['ROLE_ADMIN'],
        preferences: { interfaceLocale: locale, preferredAudioLocale: null,
          preferredSubtitleLocale: null, subtitlesEnabled: false }, createdAt: null } })
    } else if (url.pathname === '/api/tags') {
      await route.fulfill({ json: { data: [
        { code: 'action', name: locale === 'es' ? 'Acción' : 'Action', slug: 'accion' },
        { code: 'drama', name: 'Drama', slug: 'drama' },
        { code: 'comedy', name: locale === 'es' ? 'Comedia' : 'Comedy', slug: 'comedia' },
        ...Array.from({ length: extraTags }, (_, index) => ({ code: 'tag-' + index,
          name: 'Etiqueta ' + String(index).padStart(4, '0'), slug: 'tag-' + index })),
      ], pagination: { pages: 1 } } })
    } else if (url.pathname === '/api/series' && method === 'POST') {
      Object.assign(series, body)
      for (const language of Object.keys(seriesTranslations)) delete seriesTranslations[language]
      for (const entry of body.translations ?? []) seriesTranslations[entry.locale] = { title: entry.title, description: entry.description }
      await route.fulfill({ json: { data: { id: 73 } } })
    } else if (url.pathname === '/api/series/73') {
      if (method === 'PATCH') {
        Object.assign(series, body)
        for (const entry of body.translations ?? []) seriesTranslations[entry.locale] = { title: entry.title, description: entry.description }
        await route.fulfill({ json: { data: { id: 73 } } })
      } else {
        const requested = url.searchParams.get('locale') ?? locale
        const resolved = seriesTranslations[requested] ? requested : Object.keys(seriesTranslations)[0] ?? locale
        await route.fulfill({ json: { data: { ...series, ...seriesTranslations[resolved], resolvedLocale: resolved } } })
      }
    } else if (url.pathname === '/api/seasons' && method === 'GET') {
      await route.fulfill({ json: { data: seasons, pagination: { pages: 1 } } })
    } else if (url.pathname === '/api/seasons' || /^\/api\/seasons\/\d+$/.test(url.pathname)) {
      if (method !== 'GET') {
        for (const entry of body.translations) translations[entry.locale] = { name: entry.name, description: entry.description }
        const data = { id: 91, seriesId: 73, seasonNumber: body.seasonNumber,
          poster: body.poster === null ? null : seasons[0]?.poster ?? null, isPublished: body.isPublished }
        seasons.splice(0, seasons.length, data)
      }
      const requested = url.searchParams.get('locale') ?? locale
      const resolved = translations[requested] ? requested : Object.keys(translations)[0] ?? locale
      const data = { ...seasons[0], ...translations[resolved], resolvedLocale: resolved }
      // Mantiene la lista localizada que consume el panel.
      if (method !== 'GET') Object.assign(seasons[0], data)
      await route.fulfill({ json: { data } })
    } else if (url.pathname === '/api/videos' && method === 'GET') {
      await route.fulfill({ json: { data: episodes, pagination: { pages: 1 } } })
    } else if (url.pathname === '/api/videos' || url.pathname === '/api/videos/81') {
      if (method !== 'GET') {
        for (const item of body.translations ?? []) videoTranslations[item.locale] = { title: item.title, description: item.description }
        const data = { ...episodes[0], ...body, id: 81, seasonId: 91, publicId: '11111111-1111-4111-8111-111111111111', thumbnail: null }
        episodes.splice(0, episodes.length, data)
      }
      const requested = url.searchParams.get('locale') ?? locale
      const resolved = videoTranslations[requested] ? requested : Object.keys(videoTranslations)[0] ?? locale
      const data = { ...episodes[0], ...videoTranslations[resolved], resolvedLocale: resolved }
      if (method !== 'GET') Object.assign(episodes[0], data)
      await route.fulfill({ json: { data } })
    } else if (url.pathname.endsWith('/sources')) {
      await route.fulfill({ status: 201, json: { data: { publicId: '22222222-2222-4222-8222-222222222222',
        videoPublicId: '11111111-1111-4111-8111-111111111111' } } })
    } else throw new Error('Unexpected request: ' + method + ' ' + url.pathname)
  })
  return { a, errors, calls, seasons, translations, episodes, videoTranslations, seriesTranslations }
}
