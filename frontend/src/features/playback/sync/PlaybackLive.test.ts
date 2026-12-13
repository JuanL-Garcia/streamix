import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlaybackLive } from './PlaybackLive'
import type { PlaybackState } from './PlaybackLive'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'

class FakeEvents {
  static instances: FakeEvents[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  close = vi.fn()
  url: URL
  options: EventSourceInit
  constructor(url: URL, options: EventSourceInit) { this.url = url; this.options = options; FakeEvents.instances.push(this) }
  message(state: PlaybackState, userId = 42) {
    this.onmessage?.({ data: JSON.stringify({ eventType: 'playback.progress_updated', data: { userId, state } }) })
  }
}
const state = (revision: string, positionSeconds = 100): PlaybackState => ({ videoPublicId: 'video', sourcePublicId: 'source', revision, positionSeconds, completed: false, lastSessionPublicId: 'remote' })
const subscription = () => ({ data: { data: { hubUrl: '/.well-known/mercure', topic: 'urn:user:42:playback', expiresAt: new Date(Date.now() + 300000).toISOString(), renewAfterSeconds: 240 } } })
const settle = async () => { for (let n = 0; n < 10; n++) await Promise.resolve() }
let live: PlaybackLive
let request: ReturnType<typeof vi.fn>
beforeEach(() => {
  vi.useFakeTimers()
  FakeEvents.instances = []
  vi.stubGlobal('EventSource', FakeEvents)
  request = vi.fn().mockImplementation(async () => subscription())
  live = new PlaybackLive(request as PrivateRequest)
})
afterEach(() => { live.stop(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('Private Mercure synchronization', () => {
  it('uses a credentialed private topic without exposing access tokens', async () => {
    live.start(42); await settle()
    const events = FakeEvents.instances[0]
    expect(events.url.pathname).toBe('/.well-known/mercure')
    expect([...events.url.searchParams]).toEqual([['topic', 'urn:user:42:playback']])
    expect(events.options).toEqual({ withCredentials: true })
    expect(request).toHaveBeenCalledWith('/api/me/playback-subscription', expect.objectContaining({ method: 'POST', body: {} }))
  })
  it('orders BIGINT revisions, drops duplicates, and accepts deliberate backwards progress', async () => {
    live.start(42); await settle()
    const events = FakeEvents.instances[0]
    const listener = vi.fn(); live.subscribe(listener)
    events.message(state('9007199254740993', 500))
    events.message(state('9007199254740992', 600))
    events.message(state('9007199254740993', 900))
    events.message(state('9007199254740994', 20))
    expect(live.get('video')?.positionSeconds).toBe(20)
    expect(listener).toHaveBeenCalledTimes(2)
  })
  it('ignores foreign, malformed and obsolete-connection messages', async () => {
    live.start(42); await settle()
    const old = FakeEvents.instances[0]
    old.message(state('2'), 99)
    old.onmessage?.({ data: '{broken' })
    old.message({ ...state('3'), revision: '1.5' })
    expect(live.get('video')).toBeUndefined()
    old.onerror?.(); await vi.advanceTimersByTimeAsync(1000)
    old.message(state('10'))
    expect(live.get('video')).toBeUndefined()
    FakeEvents.instances[1].message(state('4'))
    expect(live.get('video')?.revision).toBe('4')
  })
  it.each([
    { hubUrl: 'https://foreign.example/.well-known/mercure' },
    { hubUrl: '/.well-known/mercure?authorization=secret' },
    { topic: 'urn:user:99:playback' },
  ])('rejects an unexpected subscription %j', async override => {
    const payload = subscription(); Object.assign(payload.data.data, override)
    request.mockResolvedValue(payload)
    live.start(42); await settle()
    expect(FakeEvents.instances).toHaveLength(0)
  })
  it('renews the authorization and requests recovery on every open', async () => {
    const listener = vi.fn(); live.subscribe(listener)
    live.start(42); await settle()
    const first = FakeEvents.instances[0]
    first.onopen?.()
    await vi.advanceTimersByTimeAsync(240000)
    expect(first.close).toHaveBeenCalled()
    expect(FakeEvents.instances).toHaveLength(2)
    FakeEvents.instances[1].onopen?.()
    expect(listener.mock.calls.map(([event]) => event.kind)).toEqual(['resync', 'resync'])
  })
  it('does not let an older recovery response overwrite a newer SSE event', async () => {
    let resolve!: (value: unknown) => void
    request.mockImplementation((path: string) => path.endsWith('/progress') ? new Promise(r => { resolve = r }) : Promise.resolve(subscription()))
    live.start(42); await settle()
    const recovery = live.refresh('video')
    FakeEvents.instances[0].message(state('11', 600))
    resolve({ data: { data: state('10', 40) } }); await recovery
    expect(live.get('video')?.positionSeconds).toBe(600)
  })
  it('retries a transient recovery failure', async () => {
    live.start(42); await settle()
    request.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: { data: state('4', 50) } })
    await live.refresh('video')
    await vi.advanceTimersByTimeAsync(5000)
    expect(live.get('video')?.positionSeconds).toBe(50)
  })
  it('closes subscriptions and drops late work on logout or account switch', async () => {
    live.start(42); await settle()
    const old = FakeEvents.instances[0]
    live.stop()
    old.message(state('100'))
    expect(old.close).toHaveBeenCalled()
    expect(live.get('video')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(500000)
    expect(request).toHaveBeenCalledTimes(1)
    live.start(99); await settle()
    old.message(state('101'))
    expect(live.get('video')).toBeUndefined()
  })
})
