import { test, expect } from '@playwright/test'
import { adminMessages } from '../src/i18n/messages/admin'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5XcAAAAASUVORK5CYII=', 'base64')

for (const locale of ['es', 'en'] as const) {
  test(`póster drag-and-drop y selector accesible ${locale}`, async ({ page }, testInfo) => {
    const a = adminMessages[locale]
    await page.setViewportSize({ width: locale === 'es' ? 390 : 1366, height: 900 })
    await page.addInitScript(({ locale }) => {
      sessionStorage.setItem('streamix.authSession', JSON.stringify({
        version: 1, token: 'drop-fixture', expiresAt: Date.now() + 3600_000,
      }))
      localStorage.setItem('streamix.interfaceLocale', locale)
    }, { locale })
    await page.route('**/api/me', route => route.fulfill({ json: {
      id: 42, email: 'drop@example.test', roles: ['ROLE_ADMIN'],
      preferences: { interfaceLocale: locale, preferredAudioLocale: null,
        preferredSubtitleLocale: null, subtitlesEnabled: false }, createdAt: null,
    } }))
    await page.route('**/api/tags?**', route => route.fulfill({ json: { data: [], pagination: { pages: 0 } } }))
    await page.goto('/admin/series/new')
    const zone = page.getByRole('button', { name: a.posterDropAction, exact: true })
    async function drop(name: string, type: string, bytes: number[]) {
      await zone.evaluate((element, payload) => {
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(new File([new Uint8Array(payload.bytes)], payload.name, { type: payload.type }))
        element.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }))
        element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
      }, { name, type, bytes })
    }
    await drop('poster.png', 'image/png', [...png])
    const image = page.getByRole('img', { name: a.posterSelectedPreview })
    await expect(image).toBeVisible()
    await expect(image).toHaveAttribute('src', /^blob:/)
    await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    const first = await image.getAttribute('src')
    await drop('bad.svg', 'image/svg+xml', [60, 115, 118, 103, 47, 62])
    await expect(page.getByRole('alert')).toHaveText(a.posterFileInvalid)
    await expect(image).toHaveAttribute('src', first!)
    await zone.focus()
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await chooser).setFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: png })
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(image).not.toHaveAttribute('src', first!)
    await expect(zone).toContainText('replacement.png')
    await zone.scrollIntoViewIfNeeded()
    const box = await zone.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    await page.screenshot({ path: testInfo.outputPath('poster-drop.png'), fullPage: true })
  })
}
