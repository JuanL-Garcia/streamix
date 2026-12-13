import { expect, test } from '@playwright/test'

for (const locale of ['es', 'en'] as const) {
  test(`vista previa, desvanecido y navegación de capítulos (${locale})`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(language => {
      sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'player-fixture', expiresAt: Date.now() + 3600000 }))
      localStorage.setItem('streamix.interfaceLocale', language)
    }, locale)
    const first = '00000000-0000-4000-8000-000000000001'
    const second = '00000000-0000-4000-8000-000000000002'
    const episode = (publicId: string) => ({ publicId, episodeNumber: publicId === first ? 1 : 2,
      seasonNumber: 2, seasonName: null, title: locale === 'es' ? 'Una nueva aventura' : 'A new adventure', thumbnail: '/next-art.svg', duration: 3665 })
    await page.route('**/next-art.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><path fill="#025a88" d="M0 0h320v180H0z"/></svg>' }))
    await page.route(url => url.pathname.startsWith('/api/'), route => {
      const url = new URL(route.request().url())
      if (url.pathname === '/api/me') return route.fulfill({ json: { id: 42, email: 'player@example.test', roles: ['ROLE_USER'], createdAt: null,
        preferences: { interfaceLocale: locale, preferredAudioLocale: 'en', preferredSubtitleLocale: 'es', subtitlesEnabled: true, adultContentEnabled: false } } })
      if (url.pathname.endsWith('/navigation')) return route.fulfill({ json: url.pathname.includes(first)
        ? { seriesId: 73, pauseInfo: { title: 'Farming Life in Another World: Las aventuras de una comunidad extraordinaria', ageLabel: 'PG-13', seasonCount: 2, episodeCount: 24, tags: [{ code: 'anime', name: 'Anime' }], description: 'Episode description. Una nueva aventura comienza en un mundo lleno de historias, amistades y lugares por descubrir. La comunidad se prepara para enfrentar nuevos desafíos y aprender a convivir mientras construye un futuro compartido.' }, nowPlaying: { seriesTitle: 'Streamix story', seasonNumber: 2, episodeNumber: url.pathname.includes(first) ? 1 : 2, episodeTitle: 'The beginning', isMovie: false }, previous: null, next: episode(second), seasons: [{ id: 1, seasonNumber: 2, name: null, episodes: [episode(first), episode(second)].map(item => ({ ...item, playbackReady: true })) }] } : { seriesId: 73, pauseInfo: { title: 'Farming Life in Another World: Las aventuras de una comunidad extraordinaria', ageLabel: 'PG-13', seasonCount: 2, episodeCount: 24, tags: [{ code: 'anime', name: 'Anime' }], description: 'Episode description. Una nueva aventura comienza en un mundo lleno de historias, amistades y lugares por descubrir. La comunidad se prepara para enfrentar nuevos desafíos y aprender a convivir mientras construye un futuro compartido.' }, nowPlaying: { seriesTitle: 'Streamix story', seasonNumber: 2, episodeNumber: url.pathname.includes(first) ? 1 : 2, episodeTitle: 'The beginning', isMovie: false }, previous: episode(first), next: null, seasons: [] } })
      if (url.pathname.startsWith('/api/media/videos/')) return route.fulfill({ json: { data: {
        masterUrl: '/api/media/hls/source/master.m3u8', sourcePublicId: 'source', audioTracks: [], subtitleTracks: [], segments: { introStart: 120, introEnd: 180, creditsStart: 500, creditsEnd: 550 } } } })
      if (url.pathname === '/api/me/playback-sessions') return route.fulfill({ json: { data: {
        sessionPublicId: 'session', sourcePublicId: 'source', state: { positionSeconds: 0, completed: false } } } })
      // Keep media pending: this test checks control behavior, not decoding real media.
      if (url.pathname.startsWith('/api/media/hls/')) return
      return route.fulfill({ json: {} })
    })
    await page.goto('/watch/' + first)
    const next = page.getByRole('button', { name: locale === 'es' ? 'Siguiente capítulo' : 'Next episode', exact: true })
    const previous = page.getByRole('button', { name: locale === 'es' ? 'Capítulo anterior' : 'Previous episode', exact: true })
    await expect(next).toBeEnabled()
    await expect(page.locator('.streamix-now-playing')).toHaveText((locale === 'es' ? 'Estás viendo: Streamix story · T2E1' : 'You are watching: Streamix story · S2E1') + ' · The beginning')
    await expect(previous).toBeDisabled()
    // Supply a deterministic media timeline; decoding remains outside this UI test.
    await page.locator('video').evaluate(node => {
      const video = node as HTMLVideoElement
      let position = 120
      Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
      Object.defineProperty(video, 'currentTime', { configurable: true, get: () => position, set: value => {
        position = value
        video.dispatchEvent(new Event('timeupdate'))
        video.dispatchEvent(new Event('seeked'))
      } })
      video.dispatchEvent(new Event('durationchange'))
    })
    const timeline = page.getByRole('slider', { name: locale === 'es' ? 'Progreso de reproducción' : 'Playback progress' })
    await expect(timeline).toHaveAttribute('aria-valuenow', '120')
    const skipIntro = page.getByRole('button', { name: locale === 'es' ? 'Saltar intro' : 'Skip intro', exact: true })
    await expect(skipIntro).toBeVisible()
    await skipIntro.click()
    await expect(timeline).toHaveAttribute('aria-valuenow', '180')
    await expect(skipIntro).toHaveCount(0)
    await timeline.press('ArrowLeft')
    await expect(skipIntro).toBeVisible()
    await page.locator('video').evaluate(node => { (node as HTMLVideoElement).currentTime = 120 })

    await expect(page.getByLabel(locale === 'es' ? 'Restante: 8:00' : 'Remaining: 8:00', { exact: true })).toBeVisible()
    const bar = (await timeline.boundingBox())!
    await timeline.click({ position: { x: bar.width / 4, y: bar.height / 2 } })
    await expect(timeline).toHaveAttribute('aria-valuenow', '150')
    expect(await page.locator('video').evaluate(node => (node as HTMLVideoElement).paused)).toBe(true)
    await page.mouse.move(bar.x + bar.width / 4, bar.y + bar.height / 2)
    await page.mouse.down()
    await page.mouse.move(bar.x + bar.width * 0.75, bar.y + bar.height / 2, { steps: 5 })
    await expect(page.locator('.streamix-seek-preview')).toContainText('7:30')
    expect(await page.locator('video').evaluate(node => (node as HTMLVideoElement).currentTime)).toBe(150)
    await page.mouse.up()
    await expect(timeline).toHaveAttribute('aria-valuenow', '450')
    await timeline.press('ArrowLeft')
    await expect(timeline).toHaveAttribute('aria-valuenow', '445')
    await page.locator('video').evaluate(node => { (node as HTMLVideoElement).currentTime = 520 })
    await next.hover()
    await expect(page.getByRole('button', { name: locale === 'es' ? 'Omitir créditos' : 'Skip credits', exact: true })).not.toBeVisible()
    await page.mouse.move(600, 200)
    await expect(page.getByRole('button', { name: locale === 'es' ? 'Omitir créditos' : 'Skip credits', exact: true })).toBeVisible()
    await page.getByRole('button', { name: locale === 'es' ? 'Omitir créditos' : 'Skip credits', exact: true }).click()
    await expect(timeline).toHaveAttribute('aria-valuenow', '550')
    await page.locator('video').evaluate(node => { (node as HTMLVideoElement).currentTime = 590 })
    await expect(page.locator('.streamix-next-countdown')).toHaveText(locale === 'es' ? 'Siguiente en 10 segundos' : 'Next in 10 seconds')
    await expect(page.locator('.streamix-next-preview[data-automatic="true"]')).toBeVisible()
    await page.locator('video').evaluate(node => { (node as HTMLVideoElement).currentTime = 599.1 })
    await expect(page.locator('.streamix-next-countdown')).toHaveText(locale === 'es' ? 'Siguiente en 1 segundo' : 'Next in 1 second')
    await timeline.press('Home')
    await expect(timeline).toHaveAttribute('aria-valuenow', '0')
    await timeline.press('End')
    await expect(timeline).toHaveAttribute('aria-valuenow', '600')
    await expect(page.getByLabel(locale === 'es' ? 'Duración total: 10:00' : 'Total duration: 10:00', { exact: true })).toBeVisible()
    const preview = page.locator('.streamix-next-preview')
    await expect(preview).toHaveCSS('opacity', '0')
    await next.hover()
    await expect(preview).toHaveCSS('opacity', '1')
    await expect(preview).toContainText(locale === 'es' ? 'Temporada 2' : 'Season 2')
    await expect(preview).toContainText('1:01:05')
    const box = await preview.boundingBox()
    expect(box!.x + box!.width).toBeCloseTo(1366 - 24, 0)
    await page.mouse.move(600, 200)
    await expect(preview).toHaveCSS('transition-duration', '1s, 0s')
    await page.waitForTimeout(350)
    const opacity = await preview.evaluate(node => Number(getComputedStyle(node).opacity))
    expect(opacity).toBeGreaterThan(0)
    expect(opacity).toBeLessThan(1)
    await expect(preview).toHaveCSS('visibility', 'hidden')
    await page.locator('.streamix-player-audio-selector').click()
    await expect(page.getByText(locale === 'es' ? 'No hay pistas disponibles.' : 'No tracks available.')).toBeVisible()
    await page.mouse.click(600, 200)
    await expect(page.locator('.streamix-track-selector[open]')).toHaveCount(0)
    await next.click()
    await expect(page).toHaveURL(new RegExp('/watch/' + second + '$'))
    await expect(next).toBeDisabled()
    await expect(previous).toBeEnabled()
    await previous.click()
    await expect(page).toHaveURL(new RegExp('/watch/' + first + '$'))
    // Espera a que se carguen la navegación y la fuente antes de simular la pausa.
    await expect(next).toBeEnabled()
    const videoElement = page.locator('video')
    await expect(videoElement).toHaveAttribute('src', /^blob:/)
    await videoElement.evaluate(node => {
      const video = node as HTMLVideoElement
      Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
      Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 200 })
      video.dispatchEvent(new Event('durationchange'))
      video.dispatchEvent(new Event('canplay'))
      video.dispatchEvent(new Event('play'))
      video.dispatchEvent(new Event('pause'))
    })
    const pauseInfo = page.locator('.streamix-pause-info')
    await expect(pauseInfo).toBeVisible()
    await expect(pauseInfo).toContainText('Episode description')
    await expect(pauseInfo.locator('img, button')).toHaveCount(0)
    const infoBox = (await pauseInfo.boundingBox())!
    const bottomControlsBox = (await page.locator('.streamix-player-controls:not(.streamix-player-topbar)').boundingBox())!
    expect(infoBox.y + infoBox.height).toBeLessThanOrEqual(bottomControlsBox.y)
    // Rotate a paused player without remounting it: full title and description must fit.
    for (const viewport of [{ width: 915, height: 412 }, { width: 780, height: 320 }, { width: 640, height: 300 }, { width: 412, height: 915 }]) {
      await page.setViewportSize(viewport)
      const bounds = await pauseInfo.evaluate(section => {
        const box = section.getBoundingClientRect()
        const heading = section.querySelector('h2')!.getBoundingClientRect()
        const description = section.querySelector('p')!.getBoundingClientRect()
        const controls = document.querySelector('.streamix-player-controls:not(.streamix-player-topbar)')!.getBoundingClientRect()
        const topbar = document.querySelector('.streamix-player-topbar')!.getBoundingClientRect()
        return { top: box.top, bottom: box.bottom, headingTop: heading.top, headingBottom: heading.bottom,
          descriptionTop: description.top, descriptionBottom: description.bottom, controlsTop: controls.top, topbarBottom: topbar.bottom }
      })
      expect(bounds.headingTop, JSON.stringify(viewport)).toBeGreaterThanOrEqual(bounds.top)
      expect(bounds.headingBottom).toBeLessThanOrEqual(bounds.bottom)
      expect(bounds.descriptionTop).toBeGreaterThanOrEqual(bounds.headingBottom)
      expect(bounds.descriptionBottom).toBeLessThanOrEqual(bounds.bottom)
      expect(bounds.headingTop).toBeGreaterThanOrEqual(bounds.topbarBottom)
      expect(bounds.descriptionBottom).toBeLessThanOrEqual(bounds.controlsTop)
      if (locale === 'es' && viewport.width === 915) await page.screenshot({ path: '/tmp/streamix-pause-landscape.png' })
    }
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.locator('video').dispatchEvent('play')
    await expect(pauseInfo).toHaveCount(0)
    // Fullscreen includes the sidebar; Escape and the button both update their state.
    const fullscreen = page.getByRole('button', { name: locale === 'es' ? 'Entrar en pantalla completa' : 'Enter fullscreen', exact: true })
    await fullscreen.click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.className)).toBe('streamix-watch')
    const exitFullscreen = page.getByRole('button', { name: locale === 'es' ? 'Salir de pantalla completa' : 'Exit fullscreen', exact: true })
    await page.getByRole('button', { name: locale === 'es' ? 'Episodios' : 'Episodes', exact: true }).click()
    await expect(page.locator('.streamix-watch')).toHaveAttribute('data-panel-open', 'true')
    await expect(page.locator('#streamix-episode-panel')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.contains(document.querySelector('#streamix-episode-panel')))).toBe(true)
    await page.locator('#streamix-episode-panel .streamix-panel-episode').nth(1).click()
    await expect(page).toHaveURL(new RegExp('/watch/' + second + '$'))
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.className)).toBe('streamix-watch')
    await expect(page.locator('.streamix-watch')).toHaveAttribute('data-panel-open', 'false')
    await previous.click()
    await expect(next).toBeEnabled()
    await exitFullscreen.click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull()
    await page.locator('.streamix-player-settings summary').click()
    const autoNext = page.getByRole('switch', { name: locale === 'es' ? 'Reproducir automáticamente el siguiente episodio' : 'Automatically play the next episode' })
    await expect(autoNext).toBeChecked()
    await autoNext.uncheck()
    expect(await page.evaluate(() => localStorage.getItem('streamix.player.autoNext'))).toBe('false')
    await autoNext.check()
    expect(await page.evaluate(() => localStorage.getItem('streamix.player.autoNext'))).toBe('true')
    await page.mouse.click(600, 200)
    await page.locator('video').evaluate(node => {
      const video = node as HTMLVideoElement
      Object.defineProperty(video, 'duration', { configurable: true, value: 600 })
      Object.defineProperty(video, 'currentTime', { configurable: true, value: 600 })
      Object.defineProperty(video, 'ended', { configurable: true, value: true })
      video.dispatchEvent(new Event('ended'))
    })
    await expect(page).toHaveURL(new RegExp('/watch/' + second + '\\?restart=1$'))
    await expect(previous).toBeEnabled()
    await previous.click()
    await expect(next).toBeEnabled()
    // Inactivity hides the layer and cursor; activity restores it without touching playback.
    const controls = page.locator('.streamix-player-controls:not(.streamix-player-topbar)')
    await expect(next).toBeEnabled()
    await page.clock.install()
    await page.mouse.move(600, 200)
    await expect(controls).toHaveAttribute('data-visible', 'true')
    await page.clock.runFor(4500)
    await expect(controls).toHaveAttribute('data-visible', 'true')
    await page.clock.runFor(700)
    await expect(controls).toHaveAttribute('data-visible', 'false')
    await expect(controls).toHaveAttribute('inert', '')
    await expect(page.locator('.streamix-player-surface')).toHaveCSS('cursor', 'none')
    await page.mouse.move(601, 200)
    await expect(controls).toHaveAttribute('data-visible', 'true')
    await page.clock.runFor(5000)
    await expect(controls).toHaveAttribute('data-visible', 'false')
    await page.keyboard.press('Shift')
    await expect(controls).toHaveAttribute('data-visible', 'true')
    await page.getByRole('button', { name: locale === 'es' ? 'Volver a la información' : 'Back to details' }).click()
    await expect(page).toHaveURL(/\/series\/73$/)
    expect(errors).toEqual([])
  })
}

for (const mode of ['container', 'video'] as const) {
  test(`pantalla completa WebKit con ${mode === 'container' ? 'contenedor' : 'video nativo'}`, async ({ page }) => {
    await page.addInitScript(fullscreenMode => {
      sessionStorage.setItem('streamix.authSession', JSON.stringify({ version: 1, token: 'player-fixture', expiresAt: Date.now() + 3600000 }))
      localStorage.setItem('streamix.interfaceLocale', 'es')
      Object.defineProperty(document, 'fullscreenEnabled', { value: false })
      const state: { active: HTMLElement | null } = { active: null }
      if (fullscreenMode === 'container') {
        Object.defineProperties(document, {
          webkitFullscreenEnabled: { value: true },
          webkitFullscreenElement: { get: () => state.active },
          webkitExitFullscreen: { value() { state.active = null; document.dispatchEvent(new Event('webkitfullscreenchange')) } },
        })
        Object.defineProperty(HTMLElement.prototype, 'webkitRequestFullscreen', {
          configurable: true,
          value(this: HTMLElement) { state.active = this; document.dispatchEvent(new Event('webkitfullscreenchange')) },
        })
      } else {
        Object.defineProperty(document, 'webkitFullscreenEnabled', { value: false })
        Object.defineProperties(HTMLVideoElement.prototype, {
          webkitSupportsFullscreen: { configurable: true, get(this: HTMLVideoElement) { return this.readyState >= 1 } },
          webkitDisplayingFullscreen: { configurable: true, get(this: HTMLVideoElement) { return state.active === this } },
          webkitEnterFullscreen: { configurable: true, value(this: HTMLVideoElement) {
            state.active = this
            this.dispatchEvent(new Event('webkitbeginfullscreen'))
          } },
          webkitExitFullscreen: { configurable: true, value(this: HTMLVideoElement) {
            state.active = null
            this.dispatchEvent(new Event('webkitendfullscreen'))
          } },
        })
      }
    }, mode)
    await page.route(url => url.pathname.startsWith('/api/'), route => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/me') return route.fulfill({ json: {
        id: 42, email: 'player@example.test', roles: ['ROLE_USER'], createdAt: null,
        preferences: { interfaceLocale: 'es', preferredAudioLocale: null, preferredSubtitleLocale: null, subtitlesEnabled: false },
      } })
      if (path.endsWith('/navigation')) return route.fulfill({ json: { seriesId: 73, previous: null, next: null } })
      if (path.startsWith('/api/media/videos/')) return
      return route.fulfill({ status: 404, json: {} })
    })
    await page.goto('/watch/00000000-0000-4000-8000-000000000001')
    const enter = page.getByRole('button', { name: 'Entrar en pantalla completa' })
    const exit = page.getByRole('button', { name: 'Salir de pantalla completa' })
    if (mode === 'video') {
      await expect(enter).toBeDisabled()
      await page.locator('video').evaluate(video => {
        Object.defineProperty(video, 'readyState', { configurable: true, value: 1 })
        video.dispatchEvent(new Event('loadedmetadata'))
      })
    }
    await expect(enter).toBeEnabled()
    await enter.click()
    await expect(exit).toHaveAttribute('aria-pressed', 'true')
    if (mode === 'video') {
      // The iPad's native Done control exits without clicking the Streamix button.
      await page.locator('video').evaluate(video => (video as HTMLVideoElement & { webkitExitFullscreen: () => void }).webkitExitFullscreen())
    } else {
      expect(await page.evaluate(() => (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement?.className)).toBe('streamix-watch')
      await exit.click()
    }
    await expect(enter).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.streamix-watch > [role=alert]')).toHaveCount(0)
  })
}
