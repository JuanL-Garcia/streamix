import { describe, expect, it, vi } from 'vitest'
import { listVideoTracks, saveVideoTrack, uploadVideoSubtitle, validSubtitleFile } from '../api/videoTracksApi'
const source = '22222222-2222-4222-8222-222222222222'
const row = { id: 3, sourceId: 4, type: 'subtitle', locale: 'es', label: 'Subtitles', isDefault: false, isForced: false,
  codec: 'webvtt', origin: 'external', trackIndex: null, processingStatus: 'pending', processingError: null }
const signal = new AbortController().signal
describe('Contrato de pistas existente', () => {
  it('lista estados reales y envía solo metadatos admitidos', async () => {
    const request = vi.fn().mockResolvedValueOnce({ status: 200, data: { data: [row] } })
      .mockResolvedValueOnce({ status: 200, data: { data: row } })
    expect(await listVideoTracks(request, source, signal)).toEqual([row])
    const values = { locale: 'es', label: 'Subtitles', isDefault: false, isForced: false }
    await saveVideoTrack(request, source, 3, values, signal)
    expect(request).toHaveBeenLastCalledWith('/api/video-sources/' + source + '/tracks/3', { method: 'PATCH', body: values, signal })
  })
  it('usa multipart real para subtítulos y conserva los booleanos del contrato', async () => {
    const request = vi.fn().mockResolvedValue({ status: 201, data: { data: row } })
    const file = new File(['WEBVTT'], 'test.vtt')
    await uploadVideoSubtitle(request, source, { locale: 'es', label: 'Subtitles', isDefault: true, isForced: false }, file, signal)
    const body = request.mock.calls[0][1].body as FormData
    expect(body.get('isDefault')).toBe('true')
    expect(body.get('isForced')).toBe('false')
    expect(body.get('file')).toBe(file)
  })
  it.each([
    ['ok.vtt', 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello', true],
    ['ok.srt', '1\n00:00:00,000 --> 00:00:01,000\nHello', true],
    ['bad.mp3', 'WEBVTT', false],
    ['bad.srt', 'not subtitles', false],
    ['bad.vtt', 'WEBVTT\0', false],
  ])('valida extensión y contenido UTF-8 de %s', async (name, content, accepted) => {
    const bytes = new TextEncoder().encode(content)
    const file = { name, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer } as File
    expect(await validSubtitleFile(file)).toBe(accepted)
  })
  it('rechaza más de 5 MiB y codificación inválida', async () => {
    expect(await validSubtitleFile({ name: 'big.vtt', size: 5 * 1024 ** 2 + 1 } as File)).toBe(false)
    expect(await validSubtitleFile({ name: 'bad.vtt', size: 2, arrayBuffer: async () => new Uint8Array([255, 255]).buffer } as File)).toBe(false)
  })
})
