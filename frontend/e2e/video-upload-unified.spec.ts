import { test, expect } from '@playwright/test'
import { videoEditorFixture } from './video-editor-fixture'
const file = { name: 'new-episode.mp4', mimeType: 'video/mp4', buffer: Buffer.from('synthetic video upload') }
for (const locale of ['es', 'en'] as const) {
  test('subida multilingüe, pestañas bloqueadas y diseño en ' + locale, async ({ page }) => {
    const { a, calls, errors, video } = await videoEditorFixture(page, locale)
    await page.setViewportSize({ width: locale === 'es' ? 390 : 1366, height: 900 })
    let created: unknown
    let uploaded = false
    await page.route('**/api/videos?*', async route => {
      if (route.request().method() !== 'POST') { await route.fallback(); return }
      created = route.request().postDataJSON()
      const body = created as { title: string; translations: { locale: string; title: string; description: string }[] }
      const requested = new URL(route.request().url()).searchParams.get('locale')
      const primary = body.translations.find(item => item.locale === requested)!
      await route.fulfill({ json: { data: { ...video, id: 82, title: primary.title, description: primary.description,
        episodeNumber: 2, duration: 0, resolvedLocale: requested, playbackReady: false } } })
    })
    await page.route('**/api/videos/public/*/sources', async route => {
      uploaded = true
      expect(route.request().headers()['content-type']).toContain('multipart/form-data')
      expect(route.request().postDataBuffer()?.toString()).toContain(file.name)
      await route.fulfill({ status: 201, json: { data: { publicId: '22222222-2222-4222-8222-222222222222', videoPublicId: video.publicId } } })
    })
    await page.goto('/admin/series/73/edit')
    await page.getByRole('button', { name: a.viewSeason + ': Season' }).click()
    await page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true }).click()
    const modal = page.getByRole('dialog', { name: a.uploadVideo })
    await expect(modal.getByRole('tab', { name: a.tabInformation })).toBeEnabled()
    for (const tab of [a.tabSegments, a.tabAudio, a.tabSubtitles]) await expect(modal.getByRole('tab', { name: tab })).toBeDisabled()
    await expect(modal.getByRole('textbox', { name: a.durationTime })).toBeDisabled()
    await modal.getByRole('tab', { name: a.tabInformation }).focus()
    await page.keyboard.press('End')
    await expect(modal.getByRole('tab', { name: a.tabInformation })).toBeFocused()
    await modal.getByRole('textbox', { name: a.videoTitle }).fill(locale === 'es' ? 'Episodio nuevo' : 'New episode')
    await modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).fill('First paragraph\n\nSecond paragraph')
    await modal.getByRole('tab', { name: locale === 'es' ? /English/ : /Español/ }).click()
    await modal.getByRole('textbox', { name: a.videoTitle }).fill(locale === 'es' ? 'New episode' : 'Episodio nuevo')
    await modal.getByRole('tab', { name: locale === 'es' ? /Español/ : /English/ }).click()
    await expect(modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true })).toHaveValue('First paragraph\n\nSecond paragraph')
    await modal.getByLabel(a.videoFile, { exact: true }).setInputFiles(file)
    expect(await modal.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expect(modal.getByRole('button', { name: a.uploadVideo, exact: true })).toBeInViewport()
    await page.screenshot({ path: 'test-results/video-upload-' + locale + '.png' })
    await modal.getByRole('button', { name: a.uploadVideo, exact: true }).click()
    await expect(modal).not.toBeVisible()
    expect(uploaded).toBe(true)
    expect(created).toMatchObject({
      seasonId: 91, title: locale === 'es' ? 'Episodio nuevo' : 'New episode', duration: 0,
      translations: expect.arrayContaining([{ locale: 'es', title: 'Episodio nuevo', description: expect.any(String) },
        { locale: 'en', title: 'New episode', description: expect.any(String) }]),
    })
    expect(calls.some(call => call.path.startsWith('/api/media/') || call.path.startsWith('/api/video-sources/'))).toBe(false)
    expect(errors).toEqual([])
  })
}
test('video pendiente habilita pestañas al confirmar ready sin perder borradores', async ({ page }) => {
  const { a, video, errors, calls, open } = await videoEditorFixture(page)
  video.playbackReady = false
  video.duration = 0
  await page.clock.install()
  const modal = await open()
  await expect(modal.getByRole('textbox', { name: a.videoTitle })).toHaveValue('Preview episode')
  await modal.getByRole('textbox', { name: a.videoTitle }).fill('Un borrador')
  await modal.getByRole('tab', { name: /English/ }).click()
  await expect(modal.getByRole('textbox', { name: a.videoTitle })).toHaveValue('')
  await modal.getByRole('textbox', { name: a.videoTitle }).fill('English draft')
  for (const tab of [a.tabSegments, a.tabAudio, a.tabSubtitles]) await expect(modal.getByRole('tab', { name: tab })).toBeDisabled()
  video.playbackReady = true
  video.duration = 1129
  await page.clock.fastForward(5100)
  await expect(modal.getByRole('tab', { name: a.tabSegments })).toBeEnabled()
  await expect(modal.getByRole('textbox', { name: a.durationTime })).toHaveValue('00:18:49')
  await expect(modal.getByRole('textbox', { name: a.videoTitle })).toHaveValue('English draft')
  await modal.getByRole('tab', { name: /Español/ }).click()
  await expect(modal.getByRole('textbox', { name: a.videoTitle })).toHaveValue('Un borrador')
  expect(calls.filter(call => call.method !== 'GET')).toHaveLength(0)
  expect(calls.some(call => call.path.startsWith('/api/media/'))).toBe(false)
  expect(errors).toEqual([])
})
test('edición solo guarda el idioma cambiado y conserva español e idiomas adicionales', async ({ page }) => {
  const { a, state, translations, open } = await videoEditorFixture(page)
  translations.ja = { title: '日本語', description: '日本語の説明' }
  const modal = await open()
  await expect(modal.getByRole('textbox', { name: a.videoTitle })).toHaveValue('Preview episode')
  await modal.getByRole('tab', { name: /English/ }).click()
  await expect(modal.getByRole('textbox', { name: a.videoTitle })).toHaveValue('')
  await modal.getByRole('textbox', { name: a.videoTitle }).fill('English title')
  await modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).fill('English description')
  await modal.getByRole('button', { name: a.seriesSave, exact: true }).click()
  await expect(modal).not.toBeVisible()
  expect(state.saved).toMatchObject({ translations: [{ locale: 'en', title: 'English title', description: 'English description' }] })
  expect(state.saved).not.toHaveProperty('title')
  expect(state.saved).not.toHaveProperty('description')
  expect(translations.es.title).toBe('Preview episode')
  expect(translations.ja.title).toBe('日本語')
})
test('fallo al leer traducciones bloquea guardado y conserva el catálogo', async ({ page }) => {
  const { a, calls, open } = await videoEditorFixture(page)
  await page.route('**/api/videos/81?*', route => route.fulfill({ status: 503, json: {} }))
  const modal = await open()
  await expect(modal.getByText(a.videoTranslationsFailed)).toBeVisible()
  await expect(modal.getByRole('button', { name: a.seriesSave, exact: true })).toBeDisabled()
  expect(calls.some(call => call.method !== 'GET')).toBe(false)
})
test('subida fallida reutiliza el ID confirmado en el reintento', async ({ page }) => {
  const { a, video } = await videoEditorFixture(page)
  let creates = 0; let patches = 0; let uploads = 0
  await page.route('**/api/videos?*', async route => {
    if (route.request().method() !== 'POST') { await route.fallback(); return }
    creates++
    await route.fulfill({ json: { data: { ...video, episodeNumber: 2, playbackReady: false } } })
  })
  await page.route('**/api/videos/81?*', async route => {
    patches++
    await route.fulfill({ json: { data: { ...video, episodeNumber: 2, playbackReady: false } } })
  })
  await page.route('**/api/videos/public/*/sources', async route => {
    if (++uploads === 1) { await route.fulfill({ status: 503, json: {} }); return }
    await route.fulfill({ status: 201, json: { data: { publicId: '22222222-2222-4222-8222-222222222222', videoPublicId: video.publicId } } })
  })
  await page.goto('/admin/series/73/edit')
  await page.getByRole('button', { name: a.viewSeason + ': Season' }).click()
  await page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true }).click()
  const modal = page.getByRole('dialog', { name: a.uploadVideo })
  await modal.getByRole('textbox', { name: a.videoTitle }).fill('Retry episode')
  await modal.getByLabel(a.videoFile, { exact: true }).setInputFiles(file)
  await modal.getByRole('button', { name: a.uploadVideo, exact: true }).click()
  await expect(modal.getByRole('alert')).toHaveText(a.videoUploadFailed)
  await expect(modal.getByRole('textbox', { name: a.videoTitle })).toHaveValue('Retry episode')
  await modal.getByRole('button', { name: a.uploadVideo, exact: true }).click()
  await expect(modal).not.toBeVisible()
  expect({ creates, patches, uploads }).toEqual({ creates: 1, patches: 1, uploads: 2 })
})
test('nueva subida confirma el descarte y no acepta descripción sin título', async ({ page }) => {
  const { a } = await videoEditorFixture(page)
  await page.goto('/admin/series/73/edit')
  await page.getByRole('button', { name: a.viewSeason + ': Season' }).click()
  await page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true }).click()
  const modal = page.getByRole('dialog', { name: a.uploadVideo })
  await modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).fill('Incomplete language')
  await modal.getByLabel(a.videoFile, { exact: true }).setInputFiles(file)
  await modal.getByRole('button', { name: a.uploadVideo, exact: true }).click()
  await expect(modal.getByRole('alert')).toHaveText(a.videoInfoInvalid)
  await page.keyboard.press('Escape')
  await modal.getByRole('button', { name: a.keepEditing }).click()
  await expect(modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true })).toHaveValue('Incomplete language')
  await modal.getByRole('button', { name: a.seriesCancel, exact: true }).click()
  await modal.getByRole('button', { name: a.discardChanges }).click()
  await expect(modal).not.toBeVisible()
})
