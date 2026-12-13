import { describe, expect, it, vi } from 'vitest'
import { readEpisode, saveEpisode } from '../api/seriesWorkspaceApi'
const row = { id: 81, publicId: '11111111-1111-4111-8111-111111111111', seasonId: 91,
  title: 'Title', description: 'Description', episodeNumber: 1, duration: 0, thumbnail: null,
  playbackReady: false, resolvedLocale: 'es' }
const signal = new AbortController().signal
const values = { title: 'English title', description: '', episodeNumber: 1, duration: 0,
  translations: [{ locale: 'en', title: 'English title', description: 'English description' }] }
describe('Contrato multilingüe de videos', () => {
  it('conserva resolvedLocale para distinguir fallback de traducción real', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    expect((await readEpisode(request, 81, 91, 'en', signal)).resolvedLocale).toBe('es')
    expect(request).toHaveBeenCalledWith('/api/videos/81?locale=en', { signal })
  })
  it.each([{ id: 82 }, { seasonId: 92 }])('rechaza otro video o temporada %j', async changes => {
    const request = vi.fn().mockResolvedValue({ data: { data: { ...row, ...changes } } })
    await expect(readEpisode(request, 81, 91, 'es', signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('crea con title directo requerido por DTO, traducciones y duración inicial cero', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    await saveEpisode(request, null, 91, 'en', values, new File(['test'], 'episode.mp4'), signal,
      { preserveProcessingFields: true })
    const [path, options] = request.mock.calls[0]
    expect(path).toBe('/api/videos?locale=en')
    expect(options.body).toMatchObject({ title: 'English title', duration: 0, filepath: 'episode.mp4', translations: values.translations })
    expect(options.body).not.toHaveProperty('description')
  })
  it('PATCH omite textos directos para no sobrescribir el idioma de la interfaz', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    await saveEpisode(request, 81, 91, 'es', values, null, signal)
    const body = request.mock.calls[0][1].body
    expect(body.translations).toEqual(values.translations)
    expect(body).not.toHaveProperty('title'); expect(body).not.toHaveProperty('description')
  })
  it('PATCH de un video pendiente no sobrescribe duración o segmentos calculados en paralelo', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    await saveEpisode(request, 81, 91, 'es', values, null, signal, { preserveProcessingFields: true })
    const body = request.mock.calls[0][1].body
    for (const field of ['duration', 'introStart', 'introEnd', 'creditsStart', 'creditsEnd']) expect(body).not.toHaveProperty(field)
    expect(body.episodeNumber).toBe(1)
  })
  it('conserva el contrato anterior cuando no se proporcionan traducciones', async () => {
    const request = vi.fn().mockResolvedValue({ data: { data: row } })
    await saveEpisode(request, 81, 91, 'es',
      { title: 'Legado', description: 'Texto', episodeNumber: 1, duration: 120 }, null, signal)
    expect(request.mock.calls[0][1].body).toMatchObject({ title: 'Legado', description: 'Texto', duration: 120 })
    expect(request.mock.calls[0][1].body).not.toHaveProperty('translations')
  })
})
