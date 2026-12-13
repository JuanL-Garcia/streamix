import { supportedLocales } from '../../../i18n/locales'
import { ApiError } from '../../../shared/api/ApiError'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'

export type AdminTag = { id: number; code: string; slug: string | null;
  names: Record<string, string>; slugs: Record<string, string> }
export type TagTranslation = { locale: string; name: string }
type LocalizedTag = { id: number; code: string; name: string | null; slug: string | null; resolvedLocale: string | null }
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function integer(value: unknown, min: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min
}
function nullable(value: unknown): value is string | null { return value === null || typeof value === 'string' }
function invalid(): never {
  throw new ApiError({ kind: 'response', status: 200, code: 'INVALID_RESPONSE', message: 'Invalid tags response.' })
}
function parse(value: unknown): LocalizedTag {
  if (!record(value) || !integer(value.id, 1) || typeof value.code !== 'string' || !value.code ||
    !nullable(value.name) || !nullable(value.slug) || !nullable(value.resolvedLocale)) return invalid()
  return { id: value.id, code: value.code, name: value.name, slug: value.slug, resolvedLocale: value.resolvedLocale }
}
async function listLanguage(request: PrivateRequest, locale: string, signal: AbortSignal) {
  const rows = new Map<number, LocalizedTag>()
  let expected: number | undefined
  for (let page = 1; ; page++) {
    const query = new URLSearchParams({ locale, page: String(page), limit: '100', sort: 'name', order: 'ASC' })
    const response = await request<unknown>('/api/tags?' + query, { signal })
    const body = response.data
    if (response.status !== 200 || !record(body) || !Array.isArray(body.data) || !record(body.pagination) ||
      !integer(body.pagination.pages, 0) || !integer(body.pagination.total, 0)) return invalid()
    if (expected !== undefined && expected !== body.pagination.total) return invalid()
    expected = body.pagination.total
    for (const item of body.data) {
      const tag = parse(item)
      if (rows.has(tag.id)) return invalid()
      rows.set(tag.id, tag)
    }
    if (page >= body.pagination.pages) {
      // Nunca presentar estadísticas de una carga parcial como si fueran globales.
      if (rows.size !== expected) return invalid()
      return rows
    }
    if (!body.data.length) return invalid()
  }
}
export async function loadAdminTags(request: PrivateRequest, signal: AbortSignal): Promise<AdminTag[]> {
  const catalogs = await Promise.all(supportedLocales.map(async language => ({
    locale: language.code, rows: await listLanguage(request, language.code, signal),
  })))
  const first = catalogs[0].rows
  if (catalogs.some(catalog => catalog.rows.size !== first.size ||
    [...first.keys()].some(id => !catalog.rows.has(id)))) return invalid()
  return [...first.values()].map(base => {
    const names: Record<string, string> = {}
    const slugs: Record<string, string> = {}
    for (const catalog of catalogs) {
      const row = catalog.rows.get(base.id)!
      if (row.code !== base.code) return invalid()
      if (row.resolvedLocale === catalog.locale) {
        if (row.name) names[catalog.locale] = row.name
        if (row.slug) slugs[catalog.locale] = row.slug
      }
    }
    return { id: base.id, code: base.code, names, slugs, slug: Object.values(slugs)[0] ?? base.slug }
  })
}
export async function saveAdminTag(request: PrivateRequest, id: number | null,
  translations: TagTranslation[], locale: string, signal: AbortSignal): Promise<number> {
  const primary = translations.find(row => row.locale === locale) ?? translations[0]
  const language = id === null && primary ? primary.locale : locale
  const response = await request<unknown>('/api/tags' + (id === null ? '' : '/' + id) +
    '?locale=' + encodeURIComponent(language), { method: id === null ? 'POST' : 'PATCH', signal,
    body: { ...(id === null ? { name: primary?.name } : {}), translations } })
  if (response.status !== 200 || !record(response.data) || !record(response.data.data) ||
    !integer(response.data.data.id, 1) || (id !== null && response.data.data.id !== id)) return invalid()
  return response.data.data.id
}
export async function deleteAdminTag(request: PrivateRequest, id: number, signal: AbortSignal) {
  const response = await request<unknown>('/api/tags/' + id, { method: 'DELETE', signal })
  if (response.status !== 200 && response.status !== 204) return invalid()
}
