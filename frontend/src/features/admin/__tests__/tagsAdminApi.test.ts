import { describe, expect, it, vi } from 'vitest'
import { loadAdminTags, saveAdminTag, deleteAdminTag } from '../api/tagsAdminApi'
import { getTagAppearance } from '../utils/tagAppearance'
const signal = new AbortController().signal
function catalog(total: number) {
  return vi.fn().mockImplementation(async (path: string) => {
    const url = new URL(path, 'http://localhost')
    const language = url.searchParams.get('locale')!
    const page = Number(url.searchParams.get('page'))
    return { status: 200, data: { data: Array.from({ length: total }, (_, index) => ({
      id: index + 1, code: 'code-' + (index + 1), name: language === 'en' && index % 2 === 0 ? 'English ' + index : 'Español ' + index,
      slug: 'server-' + index, resolvedLocale: language === 'en' && index % 2 === 0 ? 'en' : 'es',
    })).slice((page - 1) * 100, page * 100), pagination: { total, pages: Math.ceil(total / 100) } } }
  })
}
describe('Catálogo administrativo de etiquetas', () => {
  it('descarga todas las páginas de todos los idiomas y no convierte fallback en inglés', async () => {
    const request = catalog(201)
    const rows = await loadAdminTags(request, signal)
    expect(rows).toHaveLength(201)
    expect(request).toHaveBeenCalledTimes(6)
    expect(rows.filter(tag => !!tag.names.en)).toHaveLength(101)
    expect(rows[1].names.en).toBeUndefined()
    expect(rows[0].names.en).toBe('English 0')
    expect(rows[1].names.es).toBe('Español 1')
  })
  it('acepta catálogo vacío real', async () => {
    expect(await loadAdminTags(catalog(0), signal)).toEqual([])
  })
  it('rechaza un catálogo parcial en lugar de ofrecer estadísticas incompletas', async () => {
    const request = catalog(2)
    const original = request.getMockImplementation()!
    request.mockImplementation(async (...args) => {
      const response = await original(...args)
      response.data.pagination.total = 20
      return response
    })
    await expect(loadAdminTags(request, signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('rechaza identidades distintas entre idiomas', async () => {
    const request = catalog(2)
    const original = request.getMockImplementation()!
    request.mockImplementation(async (...args) => {
      const response = await original(...args)
      if (args[0].includes('locale=en')) response.data.data[0].id = 99
      return response
    })
    await expect(loadAdminTags(request, signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('no oculta un fallo de la API', async () => {
    const request = vi.fn().mockRejectedValue(new Error('offline'))
    await expect(loadAdminTags(request, signal)).rejects.toThrow('offline')
  })
  it('crea con nombre obligatorio en el idioma real y nunca envía código, slug ni icono', async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: { id: 5 } } })
    expect(await saveAdminTag(request, null, [{ locale: 'en', name: 'Action' }], 'es', signal)).toBe(5)
    expect(request).toHaveBeenCalledWith('/api/tags?locale=en', { method: 'POST', signal,
      body: { name: 'Action', translations: [{ locale: 'en', name: 'Action' }] } })
  })
  it('PATCH conserva slugs y códigos omitiendo ambos y el nombre directo', async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: { id: 5 } } })
    await saveAdminTag(request, 5, [{ locale: 'en', name: 'Updated' }], 'es', signal)
    expect(request.mock.calls[0][1].body).toEqual({ translations: [{ locale: 'en', name: 'Updated' }] })
  })
  it('rechaza un ID inesperado al actualizar', async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: { id: 6 } } })
    await expect(saveAdminTag(request, 5, [], 'es', signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it.each([200, 204])('elimina utilizando DELETE y no modifica relaciones desde React (%s)', async status => {
    const request = vi.fn().mockResolvedValue({ status, data: { data: null } })
    await deleteAdminTag(request, 5, signal)
    expect(request).toHaveBeenCalledWith('/api/tags/5', { method: 'DELETE', signal })
  })
})
describe('Apariencia decorativa estable', () => {
  it.each(['accion', 'aventura', 'comedia', 'drama', 'fantasia', 'ciencia-ficcion', 'misterio', 'romance', 'terror'])('mapa conocido %s', slug => {
    expect(getTagAppearance(slug).path).not.toBe(getTagAppearance('desconocida').path)
    expect(getTagAppearance(slug)).toEqual(getTagAppearance(slug))
  })
  it('utiliza icono genérico y color determinista en desconocidas', () => {
    const first = getTagAppearance('slug-nuevo')
    expect(first).toEqual(getTagAppearance('slug-nuevo'))
    expect(first.path).toBe(getTagAppearance('otro-slug').path)
    expect(first.color).toMatch(/bg-/)
  })
})
