import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { adminMessages } from '../src/i18n/messages/admin'

export async function videoEditorFixture(page: Page, locale: 'es' | 'en' = 'es') {
  const a = adminMessages[locale]
  const source = '22222222-2222-4222-8222-222222222222'
  await page.addInitScript(({ locale }) => {
    sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'preview-fixture', expiresAt: Date.now() + 3600_000 }))
    localStorage.setItem('streamix.interfaceLocale', locale)
  }, { locale })
  const video = { id: 81, publicId: '11111111-1111-4111-8111-111111111111', seasonId: 91,
    episodeNumber: 1, title: 'Preview episode', description: 'Description', duration: 3,
    thumbnail: '/test-thumbnail.svg', playbackReady: true,
    introStart: null as number | null, introEnd: null as number | null, creditsStart: null as number | null, creditsEnd: null as number | null }
  type Track = { id: number; sourceId: number; type: 'audio' | 'subtitle'; locale: string; label: string;
    isDefault: boolean; isForced: boolean; codec: string; origin: 'embedded' | 'external';
    trackIndex: number | null; processingStatus: string; processingError: string | null }
  const tracks: Track[] = [
    { id: 11, sourceId: 200, type: 'audio', locale: 'ja', label: 'Original audio', isDefault: true, isForced: false, codec: 'aac', origin: 'embedded', trackIndex: 1, processingStatus: 'ready', processingError: null },
    { id: 12, sourceId: 200, type: 'audio', locale: 'es-419', label: 'Spanish audio', isDefault: false, isForced: false, codec: 'aac', origin: 'embedded', trackIndex: 2, processingStatus: 'ready', processingError: null },
    { id: 13, sourceId: 200, type: 'subtitle', locale: 'en', label: 'English subtitles', isDefault: false, isForced: false, codec: 'webvtt', origin: 'external', trackIndex: null, processingStatus: 'ready', processingError: null },
    { id: 14, sourceId: 200, type: 'subtitle', locale: 'es', label: 'Spanish subtitles', isDefault: false, isForced: false, codec: 'subrip', origin: 'external', trackIndex: null, processingStatus: 'pending', processingError: null },
  ]
  const translations: Record<string, { title: string; description: string }> = {
    [locale]: { title: video.title, description: video.description },
  }
  const state = { failSave: false, failTracks: false, failTrackSave: false, saved: undefined as unknown }
  const calls: { method: string; path: string; body: unknown }[] = []
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/test-thumbnail.svg', route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#153269"/></svg>' }))
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    const body = request.headers()['content-type']?.includes('application/json') ? request.postDataJSON() : request.postData()
    calls.push({ method, path, body })
    if (path.startsWith('/api/media/') || path.startsWith('/api/video-sources/')) expect(request.headers().authorization).toBe('Bearer preview-fixture')
    let data: unknown
    if (path === '/api/me') data = { id: 42, email: 'preview@example.test', roles: ['ROLE_ADMIN'],
      createdAt: null, preferences: { interfaceLocale: locale, preferredAudioLocale: null,
        preferredSubtitleLocale: null, subtitlesEnabled: false } }
    else if (path === '/api/me/playback-subscription') return route.fulfill({ status: 403, json: {} })
    else if (path === '/api/series/73') data = { data: { id: 73, title: 'Series', description: '',
      resolvedLocale: locale, poster: null, ageRating: 13, isPublished: false, tags: [] } }
    else if (path === '/api/tags') data = { data: [], pagination: { pages: 0 } }
    else if (path === '/api/seasons') data = { data: [{ id: 91, seriesId: 73, seasonNumber: 1,
      name: 'Season', description: '', poster: null, isPublished: false, resolvedLocale: locale }], pagination: { pages: 1 } }
    else if (path === '/api/videos') data = { data: [video], pagination: { pages: 1 } }
    else if (path === '/api/videos/81') {
      if (method === 'PATCH' && state.failSave) { await route.fulfill({ status: 500, json: {} }); return }
      if (method === 'PATCH') {
        state.saved = body
        Object.assign(video, body)
        for (const item of body.translations ?? []) translations[item.locale] = { title: item.title, description: item.description }
      }
      const requested = new URL(request.url()).searchParams.get('locale') ?? locale
      const resolved = translations[requested] ? requested : locale
      data = { data: { ...video, ...translations[resolved], resolvedLocale: resolved } }
    } else if (path === '/api/media/videos/' + video.publicId) data = { data: {
      masterUrl: '/api/media/fixture/master.m3u8', videoPublicId: video.publicId, sourcePublicId: source } }
    else if (path === '/api/video-sources/' + source + '/tracks' && method === 'GET') {
      if (state.failTracks) { await route.fulfill({ status: 503, json: {} }); return }
      data = { data: tracks }
    } else if (path.startsWith('/api/video-sources/' + source + '/tracks/') && method === 'PATCH') {
      if (state.failTrackSave) { await route.fulfill({ status: 500, json: {} }); return }
      const track = tracks.find(row => row.id === Number(path.split('/').pop()))!
      Object.assign(track, body); data = { data: track }
    } else if (path === '/api/video-sources/' + source + '/subtitles' && method === 'POST') {
      if (state.failTrackSave) { await route.fulfill({ status: 500, json: {} }); return }
      expect(request.headers()['content-type']).toContain('multipart/form-data')
      expect(request.postDataBuffer()?.toString()).toContain('WEBVTT')
      const track: Track = { id: 15, sourceId: 200, type: 'subtitle', locale: 'es', label: 'New subtitles',
        isDefault: false, isForced: false, codec: 'webvtt', origin: 'external', trackIndex: null, processingStatus: 'pending', processingError: null }
      tracks.push(track)
      await route.fulfill({ status: 201, json: { data: track } }); return
    } else if (path === '/api/media/fixture/master.m3u8') {
      await route.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="/api/media/hls/' + source + '/fixture/subtitles/13/fixture/index.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=400000,SUBTITLES="subs"\n/api/media/fixture/index.m3u8\n' }); return
    } else if (path === '/api/media/fixture/index.m3u8') {
      await route.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: await readFile('e2e/fixtures/preview/index.m3u8') }); return
    } else if (path === '/api/media/fixture/segment_000000.ts') {
      await route.fulfill({ contentType: 'video/mp2t', body: await readFile('e2e/fixtures/preview/segment_000000.ts.bin') }); return
    } else if (path.includes('/subtitles/13/') && path.endsWith('.m3u8')) {
      await route.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-TARGETDURATION:3\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:3.0,\ntrack.vtt\n#EXT-X-ENDLIST\n' }); return
    } else if (path.includes('/subtitles/13/') && path.endsWith('.vtt')) {
      await route.fulfill({ contentType: 'text/vtt', body: 'WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:126000\n\n00:00:00.000 --> 00:00:03.000\nSynthetic preview subtitle\n' }); return
    } else throw new Error('Unexpected request: ' + method + ' ' + path)
    await route.fulfill({ json: data })
  })
  async function open() {
    await page.goto('/admin/series/73/edit')
    await page.getByRole('button', { name: a.viewSeason + ': Season', exact: true }).click()
    const edit = page.getByRole('button', { name: a.editVideo + ': ' + video.title })
    await edit.click()
    return page.getByRole('dialog', { name: a.editVideo })
  }
  return { a, video, state, tracks, calls, errors, open, translations }
}
