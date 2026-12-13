import { test, expect } from '@playwright/test'
import { workspaceFixture } from './series-workspace-fixture'


test('etiquetas del formulario: selección, búsqueda y quitar sin bloquear la página', async ({ page }) => {
  const { a, errors } = await workspaceFixture(page)
  await page.goto('/admin/series/73/edit')
  await expect(page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true })).toHaveValue('Serie de prueba')
  const trigger = page.locator('summary[aria-controls]')
  await trigger.click()
  const group = page.getByRole('group', { name: a.tagFilter, exact: true })
  await group.getByRole('checkbox', { name: 'Acción', exact: true }).check()
  await expect(page.getByRole('button', { name: a.removeTag.replace('{name}', 'Acción') })).toBeVisible()
  await group.getByRole('checkbox', { name: 'Drama', exact: true }).check()
  await group.getByRole('searchbox').fill('com')
  await group.getByRole('checkbox', { name: 'Comedia', exact: true }).check()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: a.removeTag.replace('{name}', 'Acción') }).click()
  await expect(trigger).toHaveText(a.tagsSelected.replace('{count}', '2'))
  expect(errors).toEqual([])
})

test('escribir todos los campos del modal de temporada mantiene la pantalla', async ({ page }) => {
  const { a, errors } = await workspaceFixture(page)
  await page.goto('/admin/series/73/edit')
  await page.getByRole('button', { name: '+ ' + a.newSeason, exact: true }).click()
  const modal = page.getByRole('dialog', { name: a.newSeason })
  await modal.getByRole('textbox', { name: a.seasonName, exact: true }).pressSequentially('Temporada de prueba')
  expect(errors).toEqual([])
  await modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).pressSequentially('Descripción con párrafos')
  await modal.getByRole('spinbutton', { name: a.seasonNumber, exact: true }).fill('2')
  await modal.getByRole('switch', { name: a.seasonPublication, exact: true }).check()
  await expect(modal.getByRole('textbox', { name: a.seasonName, exact: true })).toHaveValue('Temporada de prueba')
  expect(errors).toEqual([])
})

for (const locale of ['es', 'en'] as const) {
  test(`serie, temporada, edición y subida de episodio en ${locale}`, async ({ page }) => {
    const { a, calls, errors } = await workspaceFixture(page, locale)
    await page.setViewportSize({ width: locale === 'es' ? 390 : 1366, height: 900 })
    await page.goto('/admin/series/new')
    await expect(page.getByRole('button', { name: '+ ' + a.newSeason, exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true })).toBeDisabled()
    await page.getByRole('textbox', { name: a.seriesTitleLabel, exact: true }).fill('Serie de prueba')
    await page.locator('summary[aria-controls]').click()
    const tag = locale === 'es' ? 'Acción' : 'Action'
    await page.getByRole('checkbox', { name: tag, exact: true }).check()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: a.seriesCreate, exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/series\/73\/edit$/)
    await expect(page.getByText(a.seriesSaved, { exact: true })).toBeVisible()
    expect(calls.find(call => call.method === 'POST' && call.path === '/api/series')?.body).toMatchObject({ tags: ['action'] })
    await expect(page.getByRole('button', { name: a.removeTag.replace('{name}', tag) })).toBeVisible()
    await page.getByRole('button', { name: '+ ' + a.newSeason, exact: true }).click()
    let modal = page.getByRole('dialog', { name: a.newSeason })
    await modal.getByRole('textbox', { name: a.seasonName, exact: true }).pressSequentially('Primera temporada')
    await modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).pressSequentially('Descripción')
    await modal.getByRole('switch', { name: a.seasonPublication }).check()
    await modal.getByRole('button', { name: a.seasonCreate, exact: true }).click()
    await expect(modal).not.toBeVisible()
    await expect(page.getByRole('button', { name: a.viewSeason + ': Primera temporada', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText(a.episodesEmpty, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: a.editSeason + ': Primera temporada', exact: true }).click()
    modal = page.getByRole('dialog', { name: a.editSeason })
    await modal.getByRole('textbox', { name: a.seasonName, exact: true }).fill('Temporada editada')
    await modal.getByRole('button', { name: a.saveSeason, exact: true }).click()
    await expect(modal).not.toBeVisible()
    await page.getByRole('button', { name: '+ ' + a.uploadVideo, exact: true }).click()
    modal = page.getByRole('dialog', { name: a.uploadVideo })
    await modal.getByRole('textbox', { name: a.videoTitle, exact: true }).pressSequentially('Episodio primero')
    await modal.getByRole('textbox', { name: a.seriesDescriptionLabel, exact: true }).pressSequentially('Descripción del episodio')
    await modal.getByRole('spinbutton', { name: a.episodeNumber, exact: true }).fill('2')
    await expect(modal.getByRole('textbox', { name: a.durationTime, exact: true })).toBeDisabled()
    await modal.getByLabel(a.videoFile, { exact: true }).setInputFiles({
      name: 'episode.mp4', mimeType: 'video/mp4', buffer: Buffer.from('video fixture'),
    })
    await modal.getByRole('button', { name: a.uploadVideo, exact: true }).click()
    await expect(modal).not.toBeVisible()
    await expect(page.getByText(a.videoUploaded, { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Episodio primero', exact: true })).toBeVisible()
    expect(calls.find(call => call.method === 'POST' && call.path === '/api/videos')?.body).toMatchObject({
      title: 'Episodio primero', duration: 0, episodeNumber: 2, seasonId: 91,
    })
    expect(errors).toEqual([])
  })
}

test('catálogo grande: seleccionar y quitar repetidamente sin errores ni cierre', async ({ page }) => {
  const { a, errors } = await workspaceFixture(page, 'es', 1000)
  await page.goto('/admin/series/73/edit')
  const trigger = page.locator('summary[aria-controls]')
  for (let index = 0; index < 15; index++) {
    await trigger.click()
    const group = page.getByRole('group', { name: a.tagFilter, exact: true })
    await group.getByRole('searchbox').fill('Etiqueta ' + String(index).padStart(4, '0'))
    await group.getByRole('checkbox', { name: 'Etiqueta ' + String(index).padStart(4, '0'), exact: true }).check()
    await page.keyboard.press('Escape')
  }
  for (let index = 0; index < 15; index++) {
    await page.getByRole('button', { name: a.removeTag.replace('{name}', 'Etiqueta ' + String(index).padStart(4, '0')) }).click()
  }
  await expect(page.getByText(a.noSelectedTags, { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})
