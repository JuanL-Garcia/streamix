import { describe, expect, it, vi } from 'vitest'
import { loadSeriesEditor, saveSeriesDetails } from '../api/seriesEditorApi'
const signal = new AbortController().signal
const base = { id: 73, title: 'Título español', description: 'Texto español', resolvedLocale: 'es',
  poster: '/poster.jpg', ageRating: 13, isPublished: false, tags: ['accion'] }
function reader(english = false) {
  return vi.fn().mockImplementation(async (path: string) => {
    if (path.startsWith('/api/tags?')) return { status: 200, data: { data: [{ code: 'action', slug: 'accion', name: 'Acción' }], pagination: { pages: 1 } } }
    const isEnglish = new URL(path, 'http://localhost').searchParams.get('locale') === 'en'
    return { status: 200, data: { data: english && isEnglish
      ? { ...base, title: 'English title', description: 'English description', resolvedLocale: 'en' } : base } }
  })
}
describe('Traducciones de series', () => {
  it('no copia el respaldo español a la traducción inglesa y conserva etiquetas por código', async () => {
    const request = reader()
    const result = await loadSeriesEditor(request, 73, 'en', signal)
    expect(result.contentLocale).toBe('es')
    expect(result.values.translations).toEqual([{ locale: 'es', title: base.title, description: base.description }])
    expect(result.values.tags).toEqual(['action'])
    expect(request.mock.calls.filter(([path]) => path.startsWith('/api/series/'))).toHaveLength(2)
  })
  it('carga ambos idiomas exactos sin mezclarlos', async () => {
    const result = await loadSeriesEditor(reader(true), 73, 'es', signal)
    expect(result.values.translations).toEqual([
      { locale: 'es', title: base.title, description: base.description },
      { locale: 'en', title: 'English title', description: 'English description' },
    ])
  })
  it.each([{ id: 74 }, { resolvedLocale: 1 }, { tags: [1] }])('rechaza el contrato inválido %j', async change => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: { ...base, ...change } } })
    await expect(loadSeriesEditor(request, 73, 'es', signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('rechaza la carga completa si falla un idioma', async () => {
    const request = reader()
    const implementation = request.getMockImplementation()!
    request.mockImplementation(async (...args) => {
      if (args[0].includes('locale=en')) throw new Error('offline')
      return implementation(...args)
    })
    await expect(loadSeriesEditor(request, 73, 'es', signal)).rejects.toThrow('offline')
  })
  it('permite una serie sin traducción localizada sin inventar un idioma', async () => {
    const request = reader()
    const implementation = request.getMockImplementation()!
    request.mockImplementation(async path => path.startsWith('/api/series/')
      ? { status: 200, data: { data: { ...base, title: null, description: null, resolvedLocale: null } } }
      : implementation(path))
    expect((await loadSeriesEditor(request, 73, 'es', signal)).values.translations).toEqual([])
  })
  it('crea solo inglés usando title directo y locale inglés para cumplir el DTO', async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: { id: 73 } } })
    await saveSeriesDetails(request, null, 'es', { title: 'English', description: 'Text', poster: '',
      ageRating: 13, isPublished: false, tags: [],
      translations: [{ locale: 'en', title: 'English', description: 'Text' }] }, signal)
    expect(request).toHaveBeenCalledWith('/api/series?locale=en', { method: 'POST', signal, body: {
      title: 'English', ageRating: 13, isPublished: false, tags: [],
      translations: [{ locale: 'en', title: 'English', description: 'Text' }],
    } })
  })
  it('PATCH manda solo traducciones editadas y no textos directos ni póster ni etiquetas omitidas', async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: { id: 73 } } })
    await saveSeriesDetails(request, 73, 'es', { title: 'English', description: 'Text', poster: '/poster.jpg',
      ageRating: 17, isPublished: true, translations: [{ locale: 'en', title: 'English', description: 'Text' }] }, signal)
    expect(request.mock.calls[0][1].body).toEqual({
      ageRating: 17, isPublished: true, translations: [{ locale: 'en', title: 'English', description: 'Text' }],
    })
  })
  it('conserva el contrato del consumidor anterior sin traducciones', async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, data: { data: { id: 73 } } })
    await saveSeriesDetails(request, 73, 'es', { title: ' Texto ', description: 'Descripción', poster: '',
      ageRating: 13, isPublished: false }, signal)
    expect(request.mock.calls[0][1].body).toEqual({ title: 'Texto', description: 'Descripción', ageRating: 13, isPublished: false })
  })
})
