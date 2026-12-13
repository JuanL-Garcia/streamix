import type { PrivateRequest } from '../../auth/types/privateRequest.types'
import { ApiError } from '../../../shared/api/ApiError'
import type { PlaybackState } from './PlaybackLive'
export type ProgressSnapshot = {
  positionSeconds: number; completed: boolean
  audioTrackId?: number | null; subtitleTrackId?: number | null; subtitlesEnabled?: boolean
}
type Payload = ProgressSnapshot & { sourcePublicId: string; sequence: number; endSession: boolean }

/** Retry the same sequence after ambiguous failures; coalesce only writes not yet sent. */
type WriterOptions = {
  request: PrivateRequest; sessionId: string; sourceId: string; lastSequence: number
  accept: (state: unknown) => void; onError: (failed: boolean) => void; canWrite: () => boolean
}
export class ProgressWriter {
  private preferences: Partial<ProgressSnapshot> = {}
  private pending: ProgressSnapshot | null = null
  private flight: Payload | null = null
  private confirmed: string | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private sending = false
  private closed = false
  private failures = 0
  private sequence: number
  private options: WriterOptions
  constructor(options: WriterOptions) { this.options = options; this.sequence = options.lastSequence }
  baseline(snapshot: ProgressSnapshot) { this.confirmed = JSON.stringify(snapshot) }
  queue(snapshot: ProgressSnapshot) {
    if (this.closed || !this.options.canWrite()) return
    if (snapshot.audioTrackId !== undefined) this.preferences.audioTrackId = snapshot.audioTrackId
    if (snapshot.subtitleTrackId !== undefined) this.preferences.subtitleTrackId = snapshot.subtitleTrackId
    if (snapshot.subtitlesEnabled !== undefined) this.preferences.subtitlesEnabled = snapshot.subtitlesEnabled
    snapshot = { ...snapshot, ...this.preferences }
    const key = JSON.stringify(snapshot)
    if (key === JSON.stringify(this.pending) || (!this.pending && !this.flight && key === this.confirmed)) return
    this.pending = { ...snapshot }
    void this.flush()
  }
  private async flush() {
    if (this.closed || this.sending || this.timer || !this.options.canWrite()) return
    if (!this.flight) {
      if (!this.pending) return
      this.flight = { ...this.pending, sourcePublicId: this.options.sourceId, sequence: ++this.sequence, endSession: false }
      this.pending = null
    }
    clearTimeout(this.timer)
    this.sending = true
    const body = this.flight
    try {
      const response = await this.options.request<{ data: { state: PlaybackState } }>('/api/me/playback-sessions/' + this.options.sessionId + '/progress', { method: 'PUT', body })
      if (this.closed || !this.options.canWrite()) return
      this.options.accept(response.data?.data?.state)
      if (this.flight !== body) return
      this.confirmed = JSON.stringify({
        positionSeconds: body.positionSeconds, completed: body.completed,
        ...(body.audioTrackId !== undefined ? { audioTrackId: body.audioTrackId } : {}),
        ...(body.subtitleTrackId !== undefined ? { subtitleTrackId: body.subtitleTrackId } : {}),
        ...(body.subtitlesEnabled !== undefined ? { subtitlesEnabled: body.subtitlesEnabled } : {}),
      })
      this.flight = null
      this.failures = 0
      this.options.onError(false)
    } catch (error) {
      if (this.closed || this.flight !== body) return
      this.options.onError(true)
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) {
        this.closed = true
        return
      }
      const delay = error instanceof ApiError && error.retryAfterSeconds
        ? error.retryAfterSeconds * 1000 : Math.min(30000, 1000 * 2 ** Math.min(this.failures++, 5))
      this.timer = setTimeout(() => { this.timer = undefined; void this.flush() }, delay)
    } finally {
      this.sending = false
      if (!this.closed && !this.flight && this.pending) void this.flush()
    }
  }
  supersede(snapshot: ProgressSnapshot) {
    // A later remote save wins over unsent/retry work from an idle paused tab.
    this.pending = null
    this.flight = null
    this.preferences = {}
    clearTimeout(this.timer)
    this.timer = undefined
    this.baseline(snapshot)
  }
  cancel() {
    this.closed = true
    clearTimeout(this.timer)
    this.pending = null
  }
  flushForExit() { this.finalWrite(false) }
  close() {
    if (this.closed) return
    this.finalWrite()
    this.closed = true
    clearTimeout(this.timer)
  }
  private finalWrite(endSession = true) {
    if (this.closed) return
    // Never re-submit an already confirmed paused position just to end a session.
    const unsaved = this.pending ?? this.flight
    if (!unsaved || !this.options.canWrite()) return
    const body = { ...unsaved, sourcePublicId: this.options.sourceId, sequence: ++this.sequence, endSession }
    void this.options.request<{ data: { state: PlaybackState } }>('/api/me/playback-sessions/' + this.options.sessionId + '/progress', { method: 'PUT', body, keepalive: true })
      .then(response => { if (this.options.canWrite()) this.options.accept(response.data?.data?.state) }).catch(() => {})
  }
}
