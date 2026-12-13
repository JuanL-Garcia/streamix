import { test, expect } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { authMessages } from '../src/i18n/messages/auth'
import { commonMessages } from '../src/i18n/messages/common'

type Locale = 'es' | 'en'
const password = 'E2e-only_Valid2734!'
const inbox = 'http://127.0.0.1:18025'

async function selectLocale(page: Page, locale: Locale) {
  await page.getByRole('combobox').selectOption(locale)
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
}

async function register(page: Page, email: string, locale: Locale) {
  await page.goto('/register')
  await selectLocale(page, locale)
  await page.locator('#register-username').fill(`E2E ${locale}`)
  await page.locator('#register-email').fill(email)
  await page.locator('#register-password').fill(password)
  await page.locator('#register-confirmation').fill(password)
  await page.locator('input[name="acceptTerms"]').check()
  const response = page.waitForResponse(r => r.url().endsWith('/api/register') && r.request().method() === 'POST')
  await page.getByRole('button', { name: authMessages[locale].registerSubmit, exact: true }).click()
  return response
}

async function login(page: Page, email: string, locale: Locale, secret = password) {
  await page.goto('/login')
  await selectLocale(page, locale)
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(secret)
  const response = page.waitForResponse(r => r.url().endsWith('/api/login') && r.request().method() === 'POST')
  await page.getByRole('button', { name: authMessages[locale].loginSubmit, exact: true }).click()
  return response
}

async function mail(request: APIRequestContext, email: string, count: number) {
  type Message = { ID: string; To: { Address: string }[]; Subject: string }
  let messages: Message[] = []
  await expect.poll(async () => {
    const response = await request.get(`${inbox}/api/v1/messages`)
    expect(response.ok()).toBeTruthy()
    const body = await response.json()
    messages = body.messages.filter((message: Message) => message.To.some(to => to.Address === email))
    return messages.length
  }).toBe(count)
  const response = await request.get(`${inbox}/api/v1/message/${messages[0].ID}`)
  expect(response.ok()).toBeTruthy()
  const body = await response.json()
  const href = String(body.HTML).match(/href="([^"]*\/api\/verify-email\?[^"]+)"/)?.[1]
  expect(href).toBeTruthy()
  const url = new URL(href!.replaceAll('&amp;', '&'))
  expect(url.origin).toBe('http://localhost:15173')
  return { url: url.toString(), subject: messages[0].Subject, html: String(body.HTML) }
}

test.beforeAll(async ({ request }) => {
  const response = await request.get('http://127.0.0.1:18081/_e2e/health')
  expect(response.headers()['x-streamix-test-environment']).toBe('auth-e2e')
  expect(await response.json()).toEqual({ environment: 'auth-e2e', database: 'streaming_test' })
  const mailbox = await request.get(`${inbox}/api/v1/messages`)
  expect(mailbox.ok()).toBeTruthy()
})

for (const locale of ['es', 'en'] as const) {
  test(`registro → SMTP → reenvío → verificación → sesión: ${locale}`, async ({ page, request }, testInfo) => {
    const a = authMessages[locale]
    const c = commonMessages[locale]
    const email = `e2e-${randomUUID()}@example.test`
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    expect((await register(page, email, locale)).status()).toBe(201)
    await expect(page).toHaveURL(/\/verify-email\/pending$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(a.pendingTitle)
    const original = await mail(request, email, 1)
    expect(original.subject).toBe(locale === 'es' ? 'Verifica tu correo y comienza en Streamix' : 'Verify your email and get started with Streamix')
    expect(original.html).toContain(`lang="${locale}"`)
    expect((await register(page, email, locale)).status()).toBe(409)
    await expect(page.locator('#register-email')).toHaveAttribute('aria-invalid', 'true')
    expect((await login(page, email, locale, 'Wrong-password!')).status()).toBe(401)
    await expect(page.getByRole('status')).toContainText(a.invalidCredentials)
    expect((await login(page, email, locale)).status()).toBe(403)
    await expect(page).toHaveURL(/\/verify-email\/unverified$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(a.unverifiedTitle)
    await expect(page.locator('dl')).not.toContainText(email)
    await page.screenshot({ path: testInfo.outputPath(`unverified-${locale}.png`), fullPage: true, animations: 'disabled' })
    const resend = page.waitForResponse(r => r.url().endsWith('/api/verify-email/resend'))
    await page.getByRole('button', { name: a.resendVerification, exact: true }).click()
    expect((await resend).status()).toBe(202)
    await expect(page.getByRole('status')).toContainText(a.resendRequested)
    const resent = await mail(request, email, 2)
    expect(resent.subject).toBe(original.subject)
    await page.goto(resent.url)
    await expect(page).toHaveURL(new RegExp(`/verify-email\\?result=success&locale=${locale}$`))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(a.verificationSuccessTitle)
    await expect(page.getByRole('link', { name: a.verificationLogin })).toBeVisible()
    const anonymous = await request.get('http://127.0.0.1:18081/api/me')
    expect(anonymous.status()).toBe(401)
    const authenticated = await login(page, email, locale)
    expect(authenticated.status()).toBe(200)
    const { token } = await authenticated.json()
    // JWT usa segundos: renovar en el mismo segundo puede producir el mismo JWT válido.
    const issuedAt = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).iat as number
    await expect.poll(() => Math.floor(Date.now() / 1000)).toBeGreaterThan(issuedAt)
    const renewed = await request.post('http://127.0.0.1:18081/api/session/refresh', { headers: { Authorization: `Bearer ${token}` } })
    expect(renewed.status()).toBe(200)
    const renewedToken = (await renewed.json()).token
    expect(renewedToken).not.toBe(token)
    expect((await request.get('http://127.0.0.1:18081/api/me', { headers: { Authorization: `Bearer ${renewedToken}` } })).status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(c.homeTitle)
    await expect(page).toHaveURL('http://localhost:15173/')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(c.homeTitle)
    for (const viewport of [{ width: 320, height: 640 }, { width: 768, height: 1024 }, { width: 1366, height: 768 }]) {
      await page.setViewportSize(viewport)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy()
      await page.getByRole('link', { name: c.skipToContent, exact: true }).focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#app-content')).toBeFocused()
      await page.screenshot({ path: testInfo.outputPath(`home-${locale}-${viewport.width}.png`), fullPage: true, animations: 'disabled' })
    }
    const other = locale === 'es' ? 'en' : 'es'
    const saved = page.waitForResponse(r => r.url().endsWith('/api/me/preferences') && r.request().method() === 'PATCH')
    await selectLocale(page, other)
    const preferences = await saved
    expect(preferences.status()).toBe(200)
    expect(preferences.request().postDataJSON()).toEqual({ interfaceLocale: other })
    const body = await preferences.json()
    expect(body.preferences).toMatchObject({ interfaceLocale: other, preferredAudioLocale: null, preferredSubtitleLocale: null, subtitlesEnabled: false })
    expect(body.roles).toEqual(['ROLE_USER'])
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', other)
    const logout = page.waitForResponse(r => r.url().endsWith('/api/logout'))
    await page.getByRole('button', { name: commonMessages[other].signOut, exact: true }).click()
    expect((await logout).status()).toBe(204)
    for (const revoked of [token, renewedToken]) {
      expect((await request.get('http://127.0.0.1:18081/api/me', { headers: { Authorization: `Bearer ${revoked}` } })).status()).toBe(401)
    }
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)
    await page.goto(resent.url)
    await expect(page).toHaveURL(new RegExp(`result=already_verified&locale=${other}$`))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(authMessages[other].verificationAlreadyTitle)
    await page.goto(`${resent.url}&tampered=1`)
    await expect(page).toHaveURL(/result=invalid&locale=/)
    expect(errors).toEqual([])
  })
}

test('cuota real de reenvío: cuarto intento devuelve Retry-After y bloquea el botón', async ({ page, request }, testInfo) => {
  const email = `limit-${randomUUID()}@example.test`
  expect((await register(page, email, 'es')).status()).toBe(201)
  const loginResponse = await login(page, email, 'es')
  const { verification } = await loginResponse.json()
  await expect(page).toHaveURL(/\/verify-email\/unverified$/)
  for (let i = 0; i < 3; i++) {
    const response = await request.post('http://127.0.0.1:18081/api/verify-email/resend', { data: { contextToken: verification.contextToken } })
    expect(response.status()).toBe(202)
  }
  const limited = page.waitForResponse(r => r.url().endsWith('/api/verify-email/resend'))
  await page.getByRole('button', { name: authMessages.es.resendVerification, exact: true }).click()
  const response = await limited
  expect(response.status()).toBe(429)
  const seconds = Number(response.headers()['retry-after'])
  expect(seconds).toBeGreaterThan(0)
  expect(seconds).toBeLessThanOrEqual(900)
  await expect(page.getByRole('button', { name: authMessages.es.resendVerification, exact: true })).toBeDisabled()
  await expect(page.getByRole('status')).toContainText(authMessages.es.resendRateLimited)
  await mail(request, email, 4) // Registro + tres reenvíos; el cuarto no envía.
  await page.screenshot({ path: testInfo.outputPath('retry-after.png'), fullPage: true, animations: 'disabled' })
})

for (const locale of ['es', 'en'] as const) {
  for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1366, height: 768 }]) {
    test(`presentación y teclado ${locale} ${viewport.width}`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const results = ['success', 'already_verified', 'invalid', 'expired']
      const routes = ['/login', '/register', '/verify-email/pending', '/verify-email/unverified',
        ...results.map(result => `/verify-email?result=${result}&locale=${locale}`)]
      for (const [index, route] of routes.entries()) {
        await page.goto(route)
        await selectLocale(page, locale)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.locator('main')).toHaveCount(1)
        const controls = page.locator('a[href], button:enabled, input:enabled:not([type="hidden"]), select:enabled')
        const count = await controls.count()
        await controls.first().focus()
        for (let control = 0; control < count; control++) {
          await expect(controls.nth(control)).toBeFocused()
          await page.keyboard.press('Tab')
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy()
        expect(await page.locator('input:not([type="checkbox"]), select').evaluateAll(elements =>
          elements.every(element => 'labels' in element && (element as HTMLInputElement).labels!.length > 0))).toBeTruthy()
        await page.screenshot({ path: testInfo.outputPath(`${index}-${locale}-${viewport.width}.png`), fullPage: true, animations: 'disabled' })
      }
      await page.goto('/login')
      await selectLocale(page, locale)
      await page.locator('#login-email').focus()
      await page.keyboard.press('Tab')
      await expect(page.locator('#login-password')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: authMessages[locale].showPassword, exact: true })).toBeFocused()
      expect(await page.locator(':focus').evaluate(element => {
        const style = getComputedStyle(element)
        return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
      })).toBeTruthy()
      await page.keyboard.press('Enter')
      await expect(page.locator('#login-password')).toHaveAttribute('type', 'text')
      await expect(page).toHaveURL(/\/login$/)
      await page.keyboard.press('Shift+Tab')
      await expect(page.locator('#login-password')).toBeFocused()
    })
  }
}

test('error visible cambia de idioma; fallo de red conserva login y datos', async ({ page, context }) => {
  await page.goto('/login')
  await selectLocale(page, 'es')
  await page.getByRole('button', { name: authMessages.es.loginSubmit, exact: true }).click()
  await expect(page.locator('#login-email')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText(authMessages.es.emailRequired, { exact: true })).toBeVisible()
  await selectLocale(page, 'en')
  await expect(page.getByText(authMessages.en.emailRequired, { exact: true })).toBeVisible()
  await page.locator('#login-email').fill('offline@example.test')
  await page.locator('#login-password').fill(password)
  await context.setOffline(true)
  await page.getByRole('button', { name: authMessages.en.loginSubmit, exact: true }).click()
  await expect(page.getByRole('status')).toContainText(authMessages.en.networkError)
  await expect(page.locator('#login-email')).toHaveValue('offline@example.test')
  await context.setOffline(false)
})

test('idioma no compatible usa español y conserva elección tras recarga', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'fr-FR' })
  try {
    const page = await context.newPage()
    await page.goto('http://localhost:15173/login')
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(authMessages.es.loginTitle)
    await selectLocale(page, 'en')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(authMessages.en.loginTitle)
  } finally {
    await context.close()
  }
})
