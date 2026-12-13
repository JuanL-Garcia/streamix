import type { PrivateRequest } from '../../auth/types/privateRequest.types'
import { ApiError } from '../../../shared/api/ApiError'

export type PlaybackState = {
  videoPublicId: string
  sourcePublicId: string
  positionSeconds: number
  completed: boolean
  revision: string
  lastSessionPublicId: string | null
  preferences?: { audioTrackId: number | null; subtitleTrackId: number | null; subtitlesEnabled: boolean }
}
export type LiveEvent = { kind: 'state'; state: PlaybackState } | { kind: 'resync' }
type Subscription = { hubUrl: string; topic: string; expiresAt: string; renewAfterSeconds: number }

export function isPlaybackState(value: unknown): value is PlaybackState {
  if (!value || typeof value !== 'object') return false
  const s = value as PlaybackState
  const p = s.preferences
  const trackId = (id: unknown) => id === null || (typeof id === 'number' && Number.isSafeInteger(id) && id > 0)
  if (p !== undefined && (!p || typeof p !== 'object' || !trackId(p.audioTrackId) || !trackId(p.subtitleTrackId) || typeof p.subtitlesEnabled !== 'boolean')) return false
  return typeof s.videoPublicId === 'string' && typeof s.sourcePublicId === 'string'
    && Number.isSafeInteger(s.positionSeconds) && s.positionSeconds >= 0
    && typeof s.completed === 'boolean' && typeof s.revision === 'string' && /^\d+$/.test(s.revision)
    && (s.lastSessionPublicId === null || typeof s.lastSessionPublicId === 'string')
}

/** One private connection per authenticated React tree. Revisions also order HTTP responses. */
export class PlaybackLive {
  private states = new Map<string, PlaybackState>()
  private listeners = new Set<(event: LiveEvent) => void>()
  private recovery = new Map<string, ReturnType<typeof setTimeout>>()
  private events: EventSource | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private controller: AbortController | null = null
  private generation = 0
  private failures = 0
  private userId: number | null = null
  version = 0
  active = false
  constructor(privateRequest: PrivateRequest) { this.request = privateRequest }
  setRequest(request: PrivateRequest) { this.request = request }
  private request: PrivateRequest
  get(videoId: string) { return this.states.get(videoId) }
  subscribe = (listener: (event: LiveEvent) => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  accept(value: unknown) {
    if (!this.active || !isPlaybackState(value)) return false
    const previous = this.get(value.videoPublicId)
    if (previous && BigInt(value.revision) <= BigInt(previous.revision)) return false
    this.states.set(value.videoPublicId, value)
    this.emit({ kind: 'state', state: value })
    return true
  }
  private emit(event: LiveEvent) {
    this.version++
    for (const listener of this.listeners) listener(event)
  }
  start(userId: number) {
    this.stop()
    this.active = true
    this.userId = userId
    window.addEventListener('online', this.reconnect)
    window.addEventListener('pageshow', this.reconnect)
    document.addEventListener('visibilitychange', this.onVisible)
    void this.connect()
  }
  stop() {
    this.active = false
    this.generation++
    clearTimeout(this.timer)
    this.controller?.abort()
    this.events?.close()
    this.events = null
    this.states.clear()
    for (const timer of this.recovery.values()) clearTimeout(timer)
    this.recovery.clear()
    this.failures = 0
    window.removeEventListener('online', this.reconnect)
    window.removeEventListener('pageshow', this.reconnect)
    document.removeEventListener('visibilitychange', this.onVisible)
  }
  private onVisible = () => { if (document.visibilityState === 'visible') this.reconnect() }
  private reconnect = () => { if (this.active) void this.connect() }
  private schedule(delay: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.connect() }, delay)
  }
  async refresh(videoId: string) {
    const generation = this.generation
    clearTimeout(this.recovery.get(videoId))
    this.recovery.delete(videoId)
    try {
      const response = await this.request<{ data: PlaybackState }>('/api/me/videos/' + encodeURIComponent(videoId) + '/progress', { signal: this.controller?.signal })
      if (generation === this.generation) this.accept(response.data?.data)
    } catch (error) {
      if (!this.active || generation !== this.generation || (error instanceof ApiError && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status))) return
      this.recovery.set(videoId, setTimeout(() => { void this.refresh(videoId) }, 5000))
    }
  }
  private async connect() {
    if (!this.active || typeof EventSource === 'undefined') return
    const generation = ++this.generation
    clearTimeout(this.timer)
    this.controller?.abort()
    const controller = new AbortController()
    this.controller = controller
    this.events?.close()
    this.events = null
    try {
      const response = await this.request<{ data: Subscription }>('/api/me/playback-subscription', { method: 'POST', body: {}, signal: controller.signal })
      if (!this.active || generation !== this.generation) return
      const subscription = response.data?.data
      if (!subscription || subscription.topic !== `urn:user:${this.userId}:playback`) throw new Error('Invalid private topic')
      const url = new URL(subscription.hubUrl, window.location.origin)
      if (url.origin !== window.location.origin || url.pathname !== '/.well-known/mercure' || url.username || url.password || url.search || url.hash) throw new Error('Invalid Mercure URL')
      url.searchParams.set('topic', subscription.topic)
      const events = new EventSource(url, { withCredentials: true })
      this.events = events
      const current = () => this.active && this.events === events && generation === this.generation
      events.onopen = () => {
        if (!current()) return
        this.failures = 0
        this.emit({ kind: 'resync' })
      }
      events.onmessage = event => {
        if (!current()) return
        try {
          const message = JSON.parse(event.data)
          if (message.eventType === 'playback.progress_updated' && message.data?.userId === this.userId) this.accept(message.data.state)
        } catch { /* Ignore malformed events without interrupting playback. */ }
      }
      events.onerror = () => {
        if (!current()) return
        events.close()
        this.events = null
        this.schedule(Math.min(30000, 1000 * 2 ** Math.min(this.failures++, 5)))
      }
      const expiresIn = Date.parse(subscription.expiresAt) - Date.now()
      const suggested = subscription.renewAfterSeconds * 1000
      this.schedule(Number.isFinite(expiresIn) && Number.isFinite(suggested)
        ? Math.max(1000, Math.min(suggested, expiresIn - 30000)) : 60000)
    } catch (error) {
      if (!this.active || generation !== this.generation) return
      if (error instanceof ApiError && [401, 403].includes(error.status)) return
      this.schedule(Math.min(30000, 1000 * 2 ** Math.min(this.failures++, 5)))
    }
  }
}
