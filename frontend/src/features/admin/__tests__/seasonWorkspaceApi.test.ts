import { describe, expect, it, vi } from 'vitest'
import { readSeasonTranslation, saveSeason, uploadSeasonPoster } from '../api/seriesWorkspaceApi'
const row = { id: 91, seriesId: 73, seasonNumber: 2, name: 'Temporada', description: null,
  resolvedLocale: 'es', isPublished: false, poster: null }
const signal = new AbortController().signal
describe('Contrato de temporadas', () => {
  it('consulta el idioma exacto sin ocultar resolvedLocale al consumidor', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    expect((await readSeasonTranslation(request, 91, 73, 'en', signal)).resolvedLocale).toBe('es')
    expect(request).toHaveBeenCalledWith('/api/seasons/91?locale=en', { signal })
  })
  it.each([{ id: 92 }, { seriesId: 74 }, { name: 3 }, { isPublished: 'false' }])('rechaza respuestas con entidad/contrato inesperado %j', async changes => {
    const request = vi.fn().mockResolvedValue({ data: { data: { ...row, ...changes } } })
    await expect(readSeasonTranslation(request, 91, 73, 'es', signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('PATCH solo envía traducciones seleccionadas y distingue quitar portada de omitirla', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    const values = { name: '', description: '', seasonNumber: 2, isPublished: false,
      translations: [{ locale: 'en', name: 'English', description: '' }] }
    await saveSeason(request, 91, 73, 'es', values, signal)
    expect(request.mock.calls[0][1].body).toEqual({
      seriesId: 73, seasonNumber: 2, isPublished: false, translations: values.translations,
    })
    await saveSeason(request, 91, 73, 'es', { ...values, poster: null }, signal)
    expect(request.mock.calls[1][1].body).toHaveProperty('poster', null)
  })
  it('mantiene compatibilidad con el consumidor antiguo de un único idioma', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    await saveSeason(request, null, 73, 'es', { name: ' Primera ', description: 'Texto', seasonNumber: 1, isPublished: false }, signal)
    expect(request.mock.calls[0][1].body.translations).toEqual([{ locale: 'es', name: 'Primera', description: 'Texto' }])
    expect(request.mock.calls[0][1].method).toBe('POST')
  })
  it('sube el archivo en multipart real y valida el ID de la respuesta', async () => {
    const request = vi.fn().mockResolvedValueOnce({ data: { data: { id: 91, poster: '/poster.png' } } })
      .mockResolvedValueOnce({ data: { data: { id: 92, poster: '/wrong.png' } } })
    const file = new File(['png'], 'poster.png', { type: 'image/png' })
    expect(await uploadSeasonPoster(request, 91, file, signal)).toBe('/poster.png')
    expect(request.mock.calls[0][1].body.get('poster')).toBe(file)
    await expect(uploadSeasonPoster(request, 91, file, signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})
