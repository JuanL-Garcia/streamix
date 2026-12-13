import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'

test('dos pestañas: avance por SSE nativo, reanudación y pausa sin sobrescritura', async ({ context }) => {
  const id = '00000000-0000-4000-8000-000000000001'
  let saved = { videoPublicId: id, sourcePublicId: 'source', revision: '1', positionSeconds: 60, completed: false, lastSessionPublicId: null as string | null }
  const streams = new Map<Page, Route>()
  let progressReads = 0
  let writes = 0
  let catalogRequests = 0
  const errors: string[] = []
  await context.addInitScript(() => {
    sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'sync-fixture', expiresAt: Date.now() + 3600000 }))
    localStorage.setItem('streamix.interfaceLocale', 'es')
  })
  await context.route('**/.well-known/mercure?*', route => {
    expect(new URL(route.request().url()).searchParams.getAll('topic')).toEqual(['urn:user:42:playback'])
    expect(route.request().headers().authorization).toBeUndefined()
    streams.set(route.request().frame().page(), route)
  })
  await context.route(url => url.pathname.startsWith('/api/'), async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/me') return route.fulfill({ json: { id: 42, email: 'sync@example.test', createdAt: null, roles: ['ROLE_USER'], preferences: { interfaceLocale: 'es', preferredAudioLocale: null, preferredSubtitleLocale: null, subtitlesEnabled: false } } })
    if (path === '/api/me/playback-subscription') return route.fulfill({ json: { data: { hubUrl: '/.well-known/mercure', topic: 'urn:user:42:playback', expiresAt: new Date(Date.now() + 300000).toISOString(), renewAfterSeconds: 240 } } })
    if (path === '/api/me/catalog') {
      catalogRequests++
      return route.fulfill({ json: { featured: [], data: [], continueWatching: [{ id: 1, title: 'Serie sincronizada', poster: null, thumbnail: null, videoPublicId: id, positionSeconds: saved.positionSeconds, duration: 600, seasonNumber: 1, episodeNumber: 1 }], pagination: { total: 1, pages: 1, page: 1, limit: 10 } } })
    }
    if (path.endsWith('/navigation')) return route.fulfill({ json: { seriesId: 1, previous: null, next: null, seasons: [] } })
    if (path.startsWith('/api/media/videos/')) return route.fulfill({ json: { data: { sourcePublicId: 'source', masterUrl: '/api/media/hls/source/master.m3u8', audioTracks: [], subtitleTracks: [] } } })
    if (path === '/api/me/playback-sessions') return route.fulfill({ json: { data: { sessionPublicId: 'session', sourcePublicId: 'source', lastSequence: 0, state: saved } } })
    if (path.includes('/playback-sessions/') && path.endsWith('/progress')) {
      writes++
      const body = route.request().postDataJSON()
      saved = { ...saved, positionSeconds: body.positionSeconds, completed: body.completed, revision: String(BigInt(saved.revision) + 1n), lastSessionPublicId: 'session' }
      return route.fulfill({ json: { data: { applied: true, state: saved } } })
    }
    if (path.endsWith('/progress')) { progressReads++; return route.fulfill({ json: { data: saved } }) }
    if (path.startsWith('/api/media/hls/')) return // No real media decoding in this UI fixture.
    return route.fulfill({ json: { data: [], pagination: { total: 0, page: 1, pages: 1, limit: 10 } } })
  })
  const home = await context.newPage()
  const player = await context.newPage()
  for (const page of [home, player]) page.on('pageerror', error => errors.push(error.message))
  await home.goto('/')
  await expect(home.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10')
  let mediaRequested!: () => void
  const mediaReady = new Promise<void>(resolve => { mediaRequested = resolve })
  player.on('request', req => { if (req.url().includes('/api/media/hls/')) mediaRequested() })
  await player.goto('/watch/' + id)
  await mediaReady
  await player.locator('video').evaluate(node => {
    const video = node as HTMLVideoElement
    Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
    Object.defineProperty(video, 'paused', { configurable: true, value: true })
    video.play = async () => {}
    video.dispatchEvent(new Event('loadedmetadata'))
  })
  expect(await player.locator('video').evaluate(node => (node as HTMLVideoElement).currentTime)).toBe(60)
  await player.locator('video').evaluate(node => { const video = node as HTMLVideoElement; video.currentTime = 300; video.dispatchEvent(new Event('seeked')) })
  await expect.poll(() => saved.positionSeconds).toBe(300)
  await expect.poll(() => streams.has(home) && streams.has(player)).toBe(true)
  const emit = async (page: Page) => {
    const route = streams.get(page)!
    streams.delete(page)
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ eventType: 'playback.progress_updated', data: { userId: 42, state: saved } }) + '\n\n' })
  }
  await emit(home)
  await expect(home.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  saved = { ...saved, revision: '20', positionSeconds: 450, lastSessionPublicId: 'another-device' }
  const beforeRemoteRead = progressReads
  await emit(player)
  await expect.poll(() => progressReads).toBeGreaterThan(beforeRemoteRead)
  expect(catalogRequests).toBeGreaterThan(1)
  expect(await player.locator('video').evaluate(node => (node as HTMLVideoElement).currentTime)).toBe(300)
  const beforeClose = writes
  await player.close()
  expect(writes).toBe(beforeClose)
  expect(saved.positionSeconds).toBe(450)
  expect(errors).toEqual([])
})
