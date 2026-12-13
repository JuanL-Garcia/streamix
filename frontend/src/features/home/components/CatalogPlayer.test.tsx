import { PlaybackLive } from '../../playback/sync/PlaybackLive'
import { PlaybackSyncContext } from '../../playback/sync/PlaybackSyncContext'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import CatalogPlayer from './CatalogPlayer'
import WatchPage from '../../playback/pages/WatchPage'
import { MemoryRouter, Route, Routes } from 'react-router'

const mock = vi.hoisted(() => ({
  audioLocale: "en", token: "private-token", requestOverride: null as ReturnType<typeof vi.fn> | null,
  request: vi.fn(), handlers: {} as Record<string, () => void>, configs: [] as { xhrSetup: (xhr: XMLHttpRequest, url: string) => void }[],
  destroy: vi.fn(), loadSource: vi.fn(), instance: null as null | { audioTrack: number; subtitleTrack: number; subtitleDisplay: boolean },
}))
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ privateRequest: mock.requestOverride ?? mock.request,
  state: { session: { token: mock.token }, user: { preferences: { preferredAudioLocale: mock.audioLocale, preferredSubtitleLocale: 'es', subtitlesEnabled: true } } },
}) }))
vi.mock('hls.js', () => ({ default: class {
  static isSupported() { return true }
  static Events = { MANIFEST_PARSED: 'manifest', ERROR: 'error', AUDIO_TRACKS_UPDATED: 'audio-tracks', AUDIO_TRACK_SWITCHED: 'audio-switch', SUBTITLE_TRACKS_UPDATED: 'subtitle-tracks', SUBTITLE_TRACK_SWITCH: 'subtitle-switch' }
  audioTracks = [{ id: 1, lang: 'en' }]
  subtitleTracks = [{ id: 2, url: '/api/media/hls/source/subtitles/7/output/track.vtt' }]
  audioTrack = -1; subtitleTrack = -1; subtitleDisplay = false
  constructor(config: { xhrSetup: (xhr: XMLHttpRequest, url: string) => void }) { mock.configs.push(config); mock.instance = this }
  on(event: string, handler: () => void) { mock.handlers[event] = handler }
  loadSource = mock.loadSource
  attachMedia() {}
  destroy = mock.destroy
} }))
beforeEach(() => {
  mock.audioLocale = "en"; mock.token = "private-token"; mock.requestOverride = null
  mock.request.mockReset(); mock.destroy.mockClear(); mock.loadSource.mockClear(); mock.configs.length = 0
  mock.handlers = {}; mock.instance = null
  localStorage.clear()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  mock.request.mockImplementation(async (path: string) => ({ status: 200, data: { data: path.startsWith('/api/media/videos/')
    ? { masterUrl: '/api/media/hls/source/master.m3u8', sourcePublicId: 'source', audioTracks: [], subtitleTracks: [{ id: 7, locale: 'es', isDefault: true }] }
    : path === '/api/me/playback-sessions' ? { sessionPublicId: 'session', sourcePublicId: 'source', state: { positionSeconds: 120, completed: false } } : {} } }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })
describe('Reproducción desde el catálogo', () => {
  it('reanuda el progreso, aplica idiomas y envía Bearer solo al transporte de media propio', async () => {
    render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video"/></I18nProvider>)
    await waitFor(() => expect(mock.configs).toHaveLength(1))
    act(() => mock.handlers.manifest())
    expect(mock.instance?.audioTrack).toBe(1)
    expect(mock.instance?.subtitleTrack).toBe(2)
    const video = screen.getByLabelText('Reproducir') as HTMLVideoElement
    Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
    fireEvent.loadedMetadata(video)
    expect(video.currentTime).toBe(120)
    Object.defineProperty(video, 'paused', { configurable: true, value: false })
    video.currentTime = 135
    fireEvent.timeUpdate(video)
    await waitFor(() => expect(mock.request).toHaveBeenCalledWith('/api/me/playback-sessions/session/progress', expect.objectContaining({ method: 'PUT', body: {
      sourcePublicId: 'source', sequence: 1, positionSeconds: 135, completed: false, endSession: false,
    } })))
    const xhr = { setRequestHeader: vi.fn() } as unknown as XMLHttpRequest
    mock.configs[0].xhrSetup(xhr, '/api/media/hls/source/master.m3u8')
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('Authorization', 'Bearer private-token')
    expect(() => mock.configs[0].xhrSetup(xhr, 'https://external.example/video.m3u8')).toThrow('Unexpected destination')
  })
  it('destruye el reproductor al salir y muestra fallos de acceso', async () => {
    mock.request.mockRejectedValueOnce(new Error('Forbidden'))
    render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="blocked"/></I18nProvider>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Reproducción no disponible')
    expect(mock.configs).toHaveLength(0)
    cleanup()
    const view = render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video"/></I18nProvider>)
    await waitFor(() => expect(mock.configs).toHaveLength(1))
    view.unmount()
    expect(mock.destroy).toHaveBeenCalledOnce()
  })
  it('ver desde el inicio ignora la posición guardada y persiste el reinicio', async () => {
    render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" startFromBeginning autoPlay/></I18nProvider>)
    await waitFor(() => expect(mock.configs).toHaveLength(1))
    const video = screen.getByLabelText('Reproducir') as HTMLVideoElement
    Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
    fireEvent.loadedMetadata(video)
    expect(video.currentTime).toBe(0)
    expect(video.play).toHaveBeenCalledOnce()
    await waitFor(() => expect(mock.request).toHaveBeenCalledWith('/api/me/playback-sessions/session/progress', expect.objectContaining({ method: 'PUT', body: {
      sourcePublicId: 'source', sequence: 1, positionSeconds: 0, completed: false, endSession: false,
    } })))
  })
  it('muestra solo play/pausa personalizado y sigue los eventos reales del video', async () => {
    render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage /></I18nProvider>)
    await waitFor(() => expect(mock.configs).toHaveLength(1))
    const video = document.querySelector('video')!
    expect(video).not.toHaveAttribute('controls')
    expect(screen.getByRole('group', { name: 'Controles de reproducción' }).querySelectorAll('.streamix-player-play-pause')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Reproducir' }))
    expect(video.play).toHaveBeenCalledOnce()
    Object.defineProperty(video, 'paused', { configurable: true, value: false })
    fireEvent.play(video)
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    expect(video.pause).toHaveBeenCalledOnce()
    Object.defineProperty(video, 'paused', { configurable: true, value: true })
    fireEvent.pause(video)
    expect(screen.getByRole('button', { name: 'Reproducir' })).toBeInTheDocument()
    fireEvent.play(video)
    Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
    Object.defineProperty(video, 'ended', { configurable: true, value: true })
    video.currentTime = 600
    fireEvent.ended(video)
    expect(screen.getByRole('button', { name: 'Reproducir' })).toBeInTheDocument()
  })

  it('sincroniza slider, mute e iconos y restaura el último volumen audible', async () => {
    render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage /></I18nProvider>)
    await waitFor(() => expect(mock.configs).toHaveLength(1))
    const video = document.querySelector('video')!
    const slider = screen.getByRole('slider', { name: 'Volumen' })
    expect(slider).toHaveValue('1')
    expect(document.getElementById('vol-high')).not.toBeNull()
    expect(document.getElementById('vol-low')).toBeNull()
    fireEvent.change(slider, { target: { value: '0.25' } })
    fireEvent.volumeChange(video)
    expect(video.volume).toBe(0.25)
    expect(document.getElementById('vol-low')).not.toBeNull()
    expect(document.getElementById('vol-high')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }))
    fireEvent.volumeChange(video)
    expect(video.muted).toBe(true)
    expect(slider).toHaveValue('0')
    expect(document.getElementById('vol-mute')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Activar sonido' }))
    fireEvent.volumeChange(video)
    expect(video.muted).toBe(false)
    expect(video.volume).toBe(0.25)
    expect(slider).toHaveValue('0.25')
    fireEvent.change(slider, { target: { value: '0' } })
    fireEvent.volumeChange(video)
    fireEvent.click(screen.getByRole('button', { name: 'Activar sonido' }))
    fireEvent.volumeChange(video)
    expect(video.volume).toBe(0.25)
    video.volume = 0.8
    fireEvent.volumeChange(video)
    expect(slider).toHaveValue('0.8')
    expect(document.getElementById('vol-high')).not.toBeNull()
  })

  it('actualiza la onda reproducida con el tiempo real y maneja duración desconocida', async () => {
    render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage /></I18nProvider>)
    await waitFor(() => expect(mock.configs).toHaveLength(1))
    const video = document.querySelector('video')!
    const progress = screen.getByRole('slider', { name: 'Progreso de reproducción' })
    expect(progress).toHaveAttribute('aria-valuenow', '0')
    Object.defineProperty(video, 'duration', { configurable: true, value: 200 })
    video.currentTime = 50
    fireEvent.timeUpdate(video)
    expect(progress).toHaveAttribute('aria-valuenow', '50')
    expect(progress.querySelector('.progress-fill')).toHaveAttribute('width', '25%')
    Object.defineProperty(video, 'duration', { configurable: true, value: Number.NaN })
    fireEvent.durationChange(video)
    expect(progress).toHaveAttribute('aria-valuenow', '0')
  })
})


describe('Navegación e idiomas del reproductor', () => {
  it.each(['es', 'en'] as const)('conecta anterior/siguiente y traduce los controles en %s', async locale => {
    const baseRequest = mock.request.getMockImplementation()!
    const episode = (id: string, number: number) => ({ publicId: id, episodeNumber: number, seasonNumber: 2,
      seasonName: null, title: null, thumbnail: '/next.jpg', duration: 3665 })
    mock.request.mockImplementation(async (path: string, ...args: unknown[]) => {
      if (path.includes('/navigation?')) return { status: 200, data: path.includes('/first/')
        ? { previous: null, next: episode('second', 2) }
        : { previous: episode('first', 1), next: null } }
      return baseRequest(path, ...args)
    })
    render(<MemoryRouter initialEntries={['/watch/first?restart=1']}><I18nProvider initialLocale={locale}>
      <Routes><Route path="/watch/:videoId" element={<WatchPage />} /></Routes>
    </I18nProvider></MemoryRouter>)
    const previousName = locale === 'es' ? 'Capítulo anterior' : 'Previous episode'
    const nextName = locale === 'es' ? 'Siguiente capítulo' : 'Next episode'
    const next = await screen.findByRole('button', { name: nextName })
    await waitFor(() => expect(next).toBeEnabled())
    expect(screen.getByRole('button', { name: previousName })).toBeDisabled()
    expect(screen.getByText(locale === 'es' ? 'Temporada 2' : 'Season 2')).toBeInTheDocument()
    expect(screen.getByText(locale === 'es' ? 'Episodio 2' : 'Episode 2')).toBeInTheDocument()
    expect(screen.getByText('1:01:05')).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: locale === 'es' ? 'Volumen' : 'Volume' })).toBeInTheDocument()
    expect(screen.getByLabelText(locale === 'es' ? 'Idioma del audio' : 'Audio language', { selector: 'summary' })).toBeInTheDocument()
    const subtitles = screen.getByLabelText(locale === 'es' ? 'Subtítulos' : 'Subtitles', { selector: 'summary' })
    fireEvent.click(subtitles)
    expect(screen.getByText(locale === 'es' ? 'Desactivados' : 'Off')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: locale === 'es' ? 'Episodios' : 'Episodes' })).toBeEnabled()
    await waitFor(() => expect(mock.configs).toHaveLength(1))
    fireEvent.click(next)
    await waitFor(() => expect(document.querySelector('main')).toHaveAttribute('data-video-id', 'second'))
    await waitFor(() => expect(mock.configs).toHaveLength(2))
    expect(mock.destroy).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: nextName })).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('button', { name: previousName })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: previousName }))
    await waitFor(() => expect(document.querySelector('main')).toHaveAttribute('data-video-id', 'first'))
  })
})


it('busca estando pausado sin reproducir y guarda la posición al terminar el salto', async () => {
  render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  fireEvent.seeked(video)
  mock.request.mockClear()
  const progress = screen.getByRole('slider', { name: 'Progreso de reproducción' })
  fireEvent.keyDown(progress, { key: 'ArrowRight' })
  expect(video.currentTime).toBe(125)
  expect(video.play).not.toHaveBeenCalled()
  expect(video.paused).toBe(true)
  fireEvent.seeked(video)
  await waitFor(() => expect(mock.request).toHaveBeenCalledWith('/api/me/playback-sessions/session/progress', expect.objectContaining({
    method: 'PUT', body: expect.objectContaining({ positionSeconds: 125, endSession: false }),
  })))
  expect(screen.getByLabelText('Transcurrido: 2:05')).toBeInTheDocument()
  expect(screen.getByLabelText('Restante: 7:55')).toBeInTheDocument()
})


it.each([undefined, false, true])('reproducción automática respeta la preferencia %s y permite volver al detalle', async saved => {
  const enabled = saved !== false
  if (saved !== undefined) localStorage.setItem('streamix.player.autoNext', String(saved))
  const base = mock.request.getMockImplementation()!
  mock.request.mockImplementation(async (path: string, ...args: unknown[]) => {
    if (path.includes('/navigation?')) return { status: 200, data: { seriesId: 73, previous: null,
      next: path.includes('/first/') ? { publicId: 'second', episodeNumber: 2, seasonNumber: 1, seasonName: null, title: null, thumbnail: null, duration: 600 } : null } }
    return base(path, ...args)
  })
  render(<MemoryRouter initialEntries={['/watch/first']}><I18nProvider initialLocale="es"><Routes>
    <Route path="/watch/:videoId" element={<WatchPage />} />
    <Route path="/series/:id" element={<h1>Detalle de serie</h1>} />
  </Routes></I18nProvider></MemoryRouter>)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente capítulo' })).toBeEnabled())
  fireEvent.click(document.querySelector('.streamix-player-settings summary')!)
  expect(screen.getByRole('switch')).toHaveProperty('checked', enabled)
  const endedVideo = document.querySelector('video')!
  Object.defineProperty(endedVideo, 'duration', { configurable: true, value: 600 })
  Object.defineProperty(endedVideo, 'ended', { configurable: true, value: true })
  endedVideo.currentTime = 600
  fireEvent.ended(endedVideo)
  await waitFor(() => expect(document.querySelector('main')).toHaveAttribute('data-video-id', enabled ? 'second' : 'first'))
  if (enabled) await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente capítulo' })).toBeDisabled())
  fireEvent.click(screen.getByRole('button', { name: 'Volver a la información' }))
  expect(await screen.findByRole('heading', { name: 'Detalle de serie' })).toBeInTheDocument()
})


it.each(['es', 'en'] as const)('cuenta los últimos segundos con el tiempo del video, incluso sin controles (%s)', async locale => {
  const next = { publicId: 'next', title: 'Next chapter', seasonLabel: 'Season 2', duration: 600, thumbnail: '/next.jpg' }
  const view = render(<I18nProvider initialLocale={locale}><CatalogPlayer publicId="video" fullPage autoNext nextEpisode={next} onEpisodeSelect={vi.fn()} /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  video.currentTime = 589.9
  fireEvent.timeUpdate(video)
  expect(document.querySelector('[data-automatic="true"]')).toBeNull()
  video.currentTime = 590
  fireEvent.timeUpdate(video)
  expect(screen.getByText(locale === 'es' ? 'Siguiente en 10 segundos' : 'Next in 10 seconds')).toBeInTheDocument()
  expect(document.querySelectorAll('.streamix-next-preview')).toHaveLength(1)
  vi.useFakeTimers()
  try {
    fireEvent.pointerMove(document.querySelector(".streamix-player-surface")!)
    act(() => vi.advanceTimersByTime(5000))
    expect(document.querySelector('.streamix-player-controls')).toHaveAttribute('data-visible', 'false')
    const card = document.querySelector('[data-automatic="true"]')!
    expect(card.closest('[aria-hidden="true"]')).toBeNull()
    expect(card).toHaveTextContent(locale === 'es' ? '10 segundos' : '10 seconds')
    video.currentTime = 599.1
    fireEvent.timeUpdate(video)
    expect(card).toHaveTextContent(locale === 'es' ? 'Siguiente en 1 segundo' : 'Next in 1 second')
    video.currentTime = 580
    fireEvent.timeUpdate(video)
    expect(document.querySelector('[data-automatic="true"]')).toBeNull()
    video.currentTime = 590
    fireEvent.timeUpdate(video)
    view.rerender(<I18nProvider initialLocale={locale}><CatalogPlayer publicId="video" fullPage autoNext={false} nextEpisode={next} onEpisodeSelect={vi.fn()} /></I18nProvider>)
    expect(document.querySelector('[data-automatic="true"]')).toBeNull()
  } finally { vi.useRealTimers() }
})


it.each([false, true])('prioriza preview y omite créditos finales respetando reproducción automática %s', async autoNext => {
  const base = mock.request.getMockImplementation()!
  mock.request.mockImplementation(async (path: string, ...args: unknown[]) => {
    const response = await base(path, ...args)
    if (path.startsWith('/api/media/videos/')) response.data.data.segments = { introStart: null, introEnd: null, creditsStart: 500, creditsEnd: 600 }
    return response
  })
  const finished = vi.fn()
  const next = { publicId: 'next', title: 'Next', seasonLabel: 'Season 1', duration: 600, thumbnail: null }
  const view = render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage autoNext={autoNext} nextEpisode={next} onEpisodeSelect={vi.fn()} onPlaybackEnded={finished} /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  video.currentTime = 595
  fireEvent.timeUpdate(video)
  if (autoNext) {
    expect(screen.getByText('Siguiente en 5 segundos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Omitir créditos' })).toBeNull()
  } else {
    expect(screen.getByRole('button', { name: 'Omitir créditos' })).toBeInTheDocument()
  }
  video.currentTime = 500
  fireEvent.timeUpdate(video)
  fireEvent.click(screen.getByRole('button', { name: 'Omitir créditos' }))
  expect(video.currentTime).toBe(600)
  expect(document.querySelector('[data-automatic="true"]')).toBeNull()
  expect(finished).toHaveBeenCalledTimes(autoNext ? 1 : 0)
  if (autoNext) { fireEvent.ended(video); expect(finished).toHaveBeenCalledOnce() }
  view.unmount()
  await waitFor(() => expect(mock.request).toHaveBeenCalledWith('/api/me/playback-sessions/session/progress', expect.objectContaining({
    body: expect.objectContaining({ completed: true, positionSeconds: 600, endSession: true }),
  })))
})


it.each([['es', false], ['en', false], ['es', true], ['en', true]] as const)('muestra la información actual en %s (película: %s)', async (locale, isMovie) => {
  const base = mock.request.getMockImplementation()!
  mock.request.mockImplementation(async (path: string, ...args: unknown[]) => {
    if (path.includes('/navigation?')) return { status: 200, data: { previous: null, next: null, nowPlaying: {
      seriesTitle: 'Streamix story', seasonNumber: 2, episodeNumber: 3, episodeTitle: 'The beginning', isMovie,
    } } }
    return base(path, ...args)
  })
  render(<MemoryRouter initialEntries={['/watch/video']}><I18nProvider initialLocale={locale}><Routes>
    <Route path="/watch/:videoId" element={<WatchPage />} />
  </Routes></I18nProvider></MemoryRouter>)
  const expected = isMovie ? 'Streamix story' : `Streamix story · ${locale === 'es' ? 'T' : 'S'}2E3 · The beginning`
  expect(await screen.findByText(expected)).toBeInTheDocument()
  expect(screen.getByText(locale === 'es' ? 'Estás viendo:' : 'You are watching:')).toBeInTheDocument()
})


it('renueva credenciales sin recargar ni reproducir un video pausado y usa el token nuevo', async () => {
  const view = render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage autoPlay /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  expect(video.play).toHaveBeenCalledOnce()
  video.currentTime = 200
  fireEvent.pause(video)
  vi.mocked(video.play).mockClear()
  mock.token = 'renewed-token'
  mock.requestOverride = vi.fn(mock.request)
  view.rerender(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage autoPlay /></I18nProvider>)
  expect(mock.destroy).not.toHaveBeenCalled()
  expect(mock.configs).toHaveLength(1)
  expect(video.currentTime).toBe(200)
  expect(video.play).not.toHaveBeenCalled()
  const xhr = { setRequestHeader: vi.fn() } as unknown as XMLHttpRequest
  mock.configs[0].xhrSetup(xhr, '/api/media/hls/source/master.m3u8')
  expect(xhr.setRequestHeader).toHaveBeenCalledWith('Authorization', 'Bearer renewed-token')
  fireEvent.seeked(video)
  await waitFor(() => expect(mock.requestOverride).toHaveBeenCalledWith('/api/me/playback-sessions/session/progress', expect.anything()))
})

it('ignora eventos ended prematuros y no avanza un capítulo pausado a mitad del video', async () => {
  const finished = vi.fn()
  render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" autoPlay onPlaybackEnded={finished} /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  video.currentTime = 200
  fireEvent.ended(video)
  expect(finished).not.toHaveBeenCalled()
  Object.defineProperty(video, 'ended', { configurable: true, value: true })
  fireEvent.ended(video)
  expect(finished).not.toHaveBeenCalled()
  video.currentTime = 600
  fireEvent.ended(video)
  expect(finished).toHaveBeenCalledOnce()
})


it('conserva posición y pausa si es necesario reconstruir HLS por cambio de preferencias', async () => {
  const view = render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage autoPlay /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  video.currentTime = 240
  fireEvent.pause(video)
  vi.mocked(video.play).mockClear()
  mock.audioLocale = 'fr'
  view.rerender(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage autoPlay /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(2))
  fireEvent.loadedMetadata(video)
  expect(video.currentTime).toBe(240)
  expect(video.play).not.toHaveBeenCalled()
})


it('muestra la ficha tras tres segundos de pausa y la retira inmediatamente al reproducir', async () => {
  const pauseInfo = { title: 'Farming Life in Another World', ageLabel: 'PG-13', seasonCount: 2, episodeCount: 24,
    tags: [{ code: 'anime', name: 'Anime' }], description: 'Descripción del capítulo actual' }
  render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage pauseInfo={pauseInfo} /></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  fireEvent.canPlay(video)
  fireEvent.play(video)
  vi.useFakeTimers()
  try {
    fireEvent.pause(video)
    act(() => vi.advanceTimersByTime(2999))
    expect(document.querySelector('.streamix-pause-info')).toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByText('Descripción del capítulo actual')).toBeInTheDocument()
    expect(screen.getByText('24 episodios')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reproducir' })).toBeInTheDocument()
    expect(document.querySelector('.streamix-pause-info img')).toBeNull()
    expect(video.play).not.toHaveBeenCalled()
    fireEvent.play(video)
    expect(document.querySelector('.streamix-pause-info')).toBeNull()
    fireEvent.pause(video)
    act(() => vi.advanceTimersByTime(2000))
    fireEvent.play(video)
    act(() => vi.advanceTimersByTime(5000))
    expect(document.querySelector('.streamix-pause-info')).toBeNull()
    expect(mock.destroy).not.toHaveBeenCalled()
  } finally { vi.useRealTimers() }
})


it('un avance remoto no mueve ni reproduce un video pausado y salir no lo sobrescribe', async () => {
  const live = new PlaybackLive(mock.request as PrivateRequest)
  live.start(42)
  const view = render(<PlaybackSyncContext value={live}><I18nProvider initialLocale="es"><CatalogPlayer publicId="video"/></I18nProvider></PlaybackSyncContext>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  expect(video.currentTime).toBe(120)
  act(() => { live.accept({ videoPublicId: 'video', sourcePublicId: 'source', revision: '9', positionSeconds: 450, completed: false, lastSessionPublicId: 'remote' }) })
  expect(video.currentTime).toBe(120)
  expect(video.play).not.toHaveBeenCalled()
  fireEvent.pause(video)
  view.unmount()
  expect(mock.request.mock.calls.filter(([path]) => path.endsWith('/progress') && path.includes('/playback-sessions/'))).toHaveLength(0)
  live.stop()
})

it('reanuda desde la revisión remota más reciente sin aceptar un GET atrasado', async () => {
  const live = new PlaybackLive(mock.request as PrivateRequest)
  live.start(42)
  live.accept({ videoPublicId: 'video', sourcePublicId: 'source', revision: '9007199254740993', positionSeconds: 310, completed: false, lastSessionPublicId: 'remote' })
  const view = render(<PlaybackSyncContext value={live}><I18nProvider initialLocale="es"><CatalogPlayer publicId="video"/></I18nProvider></PlaybackSyncContext>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  expect(video.currentTime).toBe(310)
  act(() => { live.accept({ videoPublicId: 'video', sourcePublicId: 'source', revision: '9007199254740994', positionSeconds: 400, completed: false, lastSessionPublicId: 'remote' }) })
  expect(video.currentTime).toBe(310)
  video.currentTime = 50; fireEvent.seeked(video)
  await waitFor(() => expect(mock.request).toHaveBeenCalledWith('/api/me/playback-sessions/session/progress', expect.objectContaining({ body: expect.objectContaining({ positionSeconds: 50 }) })))
  view.unmount(); live.stop()
})


it('restaura y guarda IDs de pistas de la BD en lugar de índices HLS', async () => {
  const base = mock.request.getMockImplementation()!
  mock.request.mockImplementation(async (path: string, ...args: unknown[]) => {
    const response = await base(path, ...args)
    if (path.startsWith('/api/media/videos/')) response.data.data.audioTracks = [{ id: 11, locale: 'en', label: 'English', isDefault: true }]
    if (path === '/api/me/playback-sessions') response.data.data.state.preferences = { audioTrackId: 11, subtitleTrackId: 7, subtitlesEnabled: true }
    return response
  })
  render(<I18nProvider initialLocale="es"><CatalogPlayer publicId="video" fullPage/></I18nProvider>)
  await waitFor(() => expect(mock.configs).toHaveLength(1))
  const hls = mock.instance as unknown as { audioTracks: unknown[]; subtitleTracks: unknown[]; audioTrack: number; subtitleTrack: number }
  hls.audioTracks = [{ id: 0, lang: 'en', url: '/api/media/sources/source/tracks/11/output/index.m3u8' }]
  hls.subtitleTracks = [{ id: 0, lang: 'es', url: '/api/media/hls/source/subtitles/7/output/track.vtt' }]
  act(() => mock.handlers.manifest())
  expect(hls.audioTrack).toBe(0)
  expect(hls.subtitleTrack).toBe(0)
  const video = document.querySelector('video')!
  Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
  fireEvent.loadedMetadata(video)
  document.querySelectorAll('details.streamix-track-selector').forEach(details => { (details as HTMLDetailsElement).open = true })
  fireEvent.click(screen.getByRole('button', { name: 'en' }))
  await waitFor(() => expect(mock.request).toHaveBeenCalledWith('/api/me/playback-sessions/session/progress', expect.objectContaining({ body: expect.objectContaining({ audioTrackId: 11, subtitleTrackId: 7, subtitlesEnabled: true }) })))
})
