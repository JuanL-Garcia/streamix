import type { Page } from '@playwright/test'
import { adminMessages } from '../src/i18n/messages/admin'
type FixtureTag = { id: number; code: string; names: Record<string, string>; slugs: Record<string, string> }
export async function tagsFixture(page: Page, locale: 'es' | 'en' = 'es', total = 23, roles = ['ROLE_ADMIN']) {
  const a = adminMessages[locale]
  const tags: FixtureTag[] = Array.from({ length: total }, (_, index) => ({
    id: index + 1, code: index === 0 ? 'accion' : 'tag-' + (index + 1),
    names: { es: index === 0 ? 'Acción' : 'Nombre ' + String(index + 1).padStart(3, '0'),
      ...(index % 3 !== 2 ? { en: index === 0 ? 'Action' : 'English ' + String(index + 1).padStart(3, '0') } : {}) },
    slugs: { es: index === 0 ? 'accion' : 'slug-es-' + (index + 1),
      ...(index % 3 !== 2 ? { en: index === 0 ? 'action' : 'slug-en-' + (index + 1) } : {}) },
  }))
  let nextId = total + 1
  const state = { failLoad: false, failSave: false, failDelete: false, failRefreshAfterSave: false }
  const calls: { method: string; url: string; body: Record<string, unknown> | null }[] = []
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(({ locale }) => {
    sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'tags-fixture', expiresAt: Date.now() + 3600_000 }))
    localStorage.setItem('streamix.interfaceLocale', locale)
  }, { locale })
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const body = request.headers()['content-type']?.includes('application/json') ? request.postDataJSON() : null
    calls.push({ method, url: url.pathname + url.search, body })
    if (url.pathname === '/api/me') {
      await route.fulfill({ json: { id: 42, email: 'tags@example.test', roles, createdAt: null,
        preferences: { interfaceLocale: locale, preferredAudioLocale: null, preferredSubtitleLocale: null, subtitlesEnabled: false } } }); return
    }
    function row(tag: FixtureTag) {
      const requested = url.searchParams.get('locale') ?? locale
      const resolved = tag.names[requested] ? requested : Object.keys(tag.names)[0] ?? null
      return { id: tag.id, code: tag.code, name: resolved ? tag.names[resolved] : null,
        slug: resolved ? tag.slugs[resolved] : null, locale: requested,
        resolvedLocale: resolved, availableLocales: Object.keys(tag.names) }
    }
    if (url.pathname === '/api/tags' && method === 'GET') {
      if (state.failLoad) { await route.fulfill({ status: 503, json: {} }); return }
      const limit = Number(url.searchParams.get('limit') ?? 10)
      const number = Number(url.searchParams.get('page') ?? 1)
      await route.fulfill({ json: { data: tags.slice((number - 1) * limit, number * limit).map(row),
        pagination: { page: number, limit, total: tags.length, pages: Math.ceil(tags.length / limit) } } }); return
    }
    if (method === 'POST' || method === 'PATCH') {
      if (state.failSave) { await route.fulfill({ status: 409, json: { code: 'CONFLICT' } }); return }
      const tag = method === 'POST' ? { id: nextId++, code: 'server-generated-' + nextId, names: {}, slugs: {} } as FixtureTag
        : tags.find(tag => tag.id === Number(url.pathname.split('/').pop()))!
      for (const translation of body.translations) {
        tag.names[translation.locale] = translation.name
        tag.slugs[translation.locale] ??= 'server-slug-' + tag.id + '-' + translation.locale
      }
      if (method === 'POST') tags.push(tag)
      if (state.failRefreshAfterSave) state.failLoad = true
      await route.fulfill({ json: { data: method === 'POST' ? row(tag) : { id: tag.id } } }); return
    }
    if (method === 'DELETE') {
      if (state.failDelete) { await route.fulfill({ status: 409, json: { code: 'TAG_IN_USE' } }); return }
      tags.splice(tags.findIndex(tag => tag.id === Number(url.pathname.split('/').pop())), 1)
      await route.fulfill({ json: { data: null } }); return
    }
    throw new Error('Unexpected tags request: ' + method + ' ' + url)
  })
  return { a, tags, state, calls, errors }
}
