import { describe, expect, it } from 'vitest'
import { ApiError } from '../../../shared/api/ApiError'
import { readPendingVerification } from './readPendingVerification'
const verification = { status: 'unverified', username: 'Demo', maskedEmail: 'd***@gma***.com', contextToken: 'a'.repeat(64), expiresIn: 600 }
function error(data: unknown, status = 403, code = 'EMAIL_NOT_VERIFIED') {
  return new ApiError({ kind: 'http', status, code, message: 'Pending', verification: data })
}
describe('readPendingVerification', () => {
  it('acepta solo contexto completo y calcula expiración local', () => {
    const before = Date.now()
    const value = readPendingVerification(error(verification))!
    expect(value).toMatchObject({ username: 'Demo', contextToken: verification.contextToken })
    expect(value.expiresAt).toBeGreaterThanOrEqual(before + 600_000)
    expect(value.expiresAt).toBeLessThanOrEqual(Date.now() + 600_000)
  })
  it.each([undefined, null, {}, { ...verification, contextToken: 'bad' },
    { ...verification, expiresIn: 0 }, { ...verification, expiresIn: 601 },
    { ...verification, expiresIn: 1.5 }, { ...verification, username: 42 },
    { ...verification, status: 'success' }])('rechaza contexto incompleto o malformado %#', (value) => {
    expect(readPendingVerification(error(value))).toBeNull()
  })
  it('no acepta datos de un 401 ni otro error', () => {
    expect(readPendingVerification(error(verification, 401, 'INVALID_CREDENTIALS'))).toBeNull()
    expect(readPendingVerification(new Error('Failure'))).toBeNull()
  })
})
