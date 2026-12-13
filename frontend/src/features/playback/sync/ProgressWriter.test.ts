import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProgressWriter } from './ProgressWriter'
import { ApiError } from '../../../shared/api/ApiError'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'
const settle = async () => { for (let n = 0; n < 10; n++) await Promise.resolve() }
const snapshot = (positionSeconds: number) => ({ positionSeconds, completed: false })
let writer: ProgressWriter
let request: ReturnType<typeof vi.fn>
let accept: ReturnType<typeof vi.fn<(state: unknown) => void>>
let onError: ReturnType<typeof vi.fn<(failed: boolean) => void>>
let active: boolean
beforeEach(() => {
  vi.useFakeTimers(); active = true
  request = vi.fn().mockResolvedValue({ data: { data: { state: { revision: '1' } } } })
  accept = vi.fn(); onError = vi.fn()
  writer = new ProgressWriter({ request: request as PrivateRequest, sessionId: 'session', sourceId: 'source', lastSequence: 0, accept, onError, canWrite: () => active })
})
afterEach(() => { writer.cancel(); vi.useRealTimers() })
describe('Progress writes across tabs', () => {
  it('does not write an unchanged paused position on close', () => {
    writer.baseline(snapshot(120))
    writer.queue(snapshot(120))
    writer.close()
    expect(request).not.toHaveBeenCalled()
  })
  it('retries an ambiguous failure with the exact same sequence and payload', async () => {
    request.mockRejectedValueOnce(new Error('network'))
    writer.queue(snapshot(150)); await settle()
    writer.queue(snapshot(160)); await settle()
    await vi.advanceTimersByTimeAsync(1000)
    expect(request.mock.calls[1][1].body).toEqual(request.mock.calls[0][1].body)
    await settle()
    expect(request.mock.calls[2][1].body).toEqual(expect.objectContaining({ sequence: 2, positionSeconds: 160 }))
    expect(onError).toHaveBeenLastCalledWith(false)
  })
  it('accepts backwards seeks and avoids redundant close writes after confirmation', async () => {
    writer.baseline(snapshot(500)); writer.queue(snapshot(20)); await settle()
    writer.close()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][1].body.positionSeconds).toBe(20)
  })
  it('keeps the latest unsaved changes on exit using keepalive and a higher sequence', async () => {
    request.mockImplementation(() => new Promise(() => {}))
    writer.queue(snapshot(150)); writer.queue(snapshot(160)); writer.close()
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[1][1]).toEqual(expect.objectContaining({ keepalive: true, body: expect.objectContaining({ positionSeconds: 160, sequence: 2, endSession: true }) }))
  })
  it('retains selected database track IDs when coalescing newer progress', async () => {
    request.mockRejectedValueOnce(new Error('offline'))
    writer.queue({ ...snapshot(40), audioTrackId: 7, subtitleTrackId: 8, subtitlesEnabled: true }); await settle()
    writer.queue(snapshot(50)); await settle()
    await vi.advanceTimersByTimeAsync(1000)
    expect(request.mock.calls.at(-1)?.[1].body).toEqual(expect.objectContaining({ positionSeconds: 50, audioTrackId: 7, subtitleTrackId: 8, subtitlesEnabled: true }))
  })
  it('stops after a source conflict instead of retrying forever', async () => {
    request.mockRejectedValue(new ApiError({ kind: 'http', status: 409, code: 'SOURCE_CHANGED', message: 'Changed' }))
    writer.queue(snapshot(20)); await settle()
    await vi.advanceTimersByTimeAsync(60000); writer.close()
    expect(request).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(true)
  })
  it('discards pending retries superseded by a later remote save while paused', async () => {
    request.mockRejectedValueOnce(new Error('ambiguous network failure'))
    writer.queue(snapshot(120)); await settle()
    writer.supersede(snapshot(120))
    writer.close()
    await vi.advanceTimersByTimeAsync(60000)
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('allows new local seeks after a remote save supersedes idle work', async () => {
    request.mockRejectedValueOnce(new Error('offline'))
    writer.queue(snapshot(120)); await settle()
    writer.supersede(snapshot(120))
    writer.queue(snapshot(30)); await settle()
    expect(request.mock.calls.at(-1)?.[1].body).toEqual(expect.objectContaining({ positionSeconds: 30, sequence: 2 }))
  })
  it('does not flush after logout' , async () => {
    request.mockRejectedValueOnce(new Error('offline'))
    writer.queue(snapshot(20)); await settle()
    active = false; writer.close()
    await vi.advanceTimersByTimeAsync(60000)
    expect(request).toHaveBeenCalledTimes(1)
  })
})
