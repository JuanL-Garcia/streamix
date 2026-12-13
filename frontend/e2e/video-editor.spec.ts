import { test, expect } from '@playwright/test'
import { videoEditorFixture } from './video-editor-fixture'

for (const locale of ['es', 'en'] as const) {
  test('edita tiempos y reproduce sin guardar avance en ' + locale, async ({ page }) => {
    await page.setViewportSize({ width: locale === 'es' ? 390 : 1366, height: 900 })
    const { a, state, calls, errors, open } = await videoEditorFixture(page, locale)
    const modal = await open()
    await modal.getByRole('tab', { name: a.tabSegments, exact: true }).click()
    const player = modal.locator('video')
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(1)
    await player.evaluate(async (video: HTMLVideoElement) => { await video.play() })
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0)
    await player.evaluate((video: HTMLVideoElement) => { video.pause(); video.currentTime = 1 })
    await modal.getByRole('button', { name: a.captureTime + ': ' + a.introStart, exact: true }).click()
    const introStart = modal.getByRole('textbox', { name: a.segmentIntroduction + ' · ' + a.segmentStart, exact: true })
    await expect(introStart).toHaveValue('00:00:01')
    await modal.getByRole('button', { name: a.seriesSave, exact: true }).click()
    await expect(modal.getByRole('alert')).toHaveText(a.markersInvalid)
    await modal.getByRole('textbox', { name: a.segmentIntroduction + ' · ' + a.segmentEnd, exact: true }).fill('00:00:02')
    await modal.getByRole('textbox', { name: a.segmentCredits + ' · ' + a.segmentStart, exact: true }).fill('00:00:02')
    await modal.getByRole('textbox', { name: a.segmentCredits + ' · ' + a.segmentEnd, exact: true }).fill('00:00:03')
    await modal.getByRole('button', { name: a.playSegment + ': ' + a.segmentIntroduction, exact: true }).click()
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThanOrEqual(2)
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true)
    await expect(introStart).toHaveValue('00:00:01')
    await modal.getByRole('button', { name: a.seriesSave, exact: true }).click()
    await expect(modal).not.toBeVisible()
    expect(state.saved).toMatchObject({ introStart: 1, introEnd: 2, creditsStart: 2, creditsEnd: 3 })
    expect(state.saved).not.toHaveProperty('filepath')
    expect(calls.some(call => (/progress|playback-sessions/.test(call.path) || call.path.includes('/sources')))).toBe(false)
    expect(errors).toEqual([])
  })
}
