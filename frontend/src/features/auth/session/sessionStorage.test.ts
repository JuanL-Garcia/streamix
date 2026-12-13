import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  clearStoredSession,
  createStoredSession,
  isSessionExpired,
  readStoredSession,
  writeStoredSession,
} from './sessionStorage'

const key = 'streamix.authSession'

describe('almacenamiento de sesión', () => {
  let previousValue: string | null

  beforeEach(() => {
    previousValue = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
  })

  afterEach(() => {
    vi.restoreAllMocks()

    if (previousValue === null) {
      sessionStorage.removeItem(key)
    } else {
      sessionStorage.setItem(key, previousValue)
    }
  })

  it('distingue almacenamiento vacío', () => {
    expect(readStoredSession()).toEqual({ kind: 'empty' })
  })

  it('guarda y recupera solo los datos permitidos', () => {
    const session = {
      version: 1 as const,
      token: 'test-token',
      expiresAt: 2_000_000,
      password: 'this-must-not-be-stored',
    }

    expect(writeStoredSession(session)).toEqual({
      kind: 'saved',
    })

    expect(readStoredSession()).toEqual({
      kind: 'available',
      session: {
        version: 1,
        token: 'test-token',
        expiresAt: 2_000_000,
      },
    })

    expect(sessionStorage.getItem(key)).not.toContain('password')
  })

  it('descarta contenido corrupto', () => {
    sessionStorage.setItem(key, '{invalid')

    expect(readStoredSession()).toEqual({ kind: 'invalid' })
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('rechaza versiones de almacenamiento desconocidas', () => {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        version: 2,
        token: 'test-token',
        expiresAt: 2_000_000,
      }),
    )

    expect(readStoredSession()).toEqual({ kind: 'invalid' })
  })

  it('distingue almacenamiento bloqueado', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(readStoredSession()).toEqual({
      kind: 'unavailable',
    })
  })

  it('informa cuando no puede persistir', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(
      writeStoredSession({
        version: 1,
        token: 'test-token',
        expiresAt: 2_000_000,
      }),
    ).toEqual({ kind: 'unavailable' })
  })

  it('elimina la sesión guardada', () => {
    writeStoredSession({
      version: 1,
      token: 'test-token',
      expiresAt: 2_000_000,
    })

    expect(clearStoredSession()).toBe(true)
    expect(readStoredSession()).toEqual({ kind: 'empty' })
  })

  it('calcula el vencimiento usando el límite más cercano', () => {
    const now = Date.parse('2026-10-14T12:00:00Z')

    const session = createStoredSession(
      {
        token: 'test-token',
        expires_in: 3600,
        session: {
          id: 123,
          expiresAt: '2026-10-14T12:30:00Z',
        },
      },
      now,
    )

    expect(session.expiresAt).toBe(
      Date.parse('2026-10-14T12:30:00Z'),
    )
  })

  it('considera vencida la sesión justo en expiresAt', () => {
    expect(
      isSessionExpired(
        {
          version: 1,
          token: 'test-token',
          expiresAt: 2_000,
        },
        2_000,
      ),
    ).toBe(true)
  })
})