import { describe, expect, it, vi } from 'vitest'
import { UploadQueue } from './UploadQueue'
import type { PrivateRequestOptions } from '../auth/types/privateRequest.types'
function deferred() { let resolve!: (value: unknown) => void; let reject!: (error: unknown) => void; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { resolve, reject, promise } }
const file = () => new File(['video'], 'movie.mp4', { type: 'video/mp4' })
const success = (id: string) => ({ status: 201, data: { data: { publicId: 'source', videoPublicId: id } } })
const flush = () => new Promise(resolve => setTimeout(resolve, 0))
describe('Global upload queue', () => {
  it('sends one file at a time and starts queued jobs with the latest authenticated request', async () => {
    const first = deferred(); const request = vi.fn().mockReturnValueOnce(first.promise)
    const next = vi.fn().mockResolvedValue(success('second'))
    let current = request
    const queue = new UploadQueue(() => current)
    queue.enqueue({ publicId: 'first', title: 'First', file: file() }); queue.enqueue({ publicId: 'second', title: 'Second', file: file() })
    expect(request).toHaveBeenCalledTimes(1)
    expect(queue.getSnapshot().map(item => item.state)).toEqual(['uploading', 'queued'])
    const options = request.mock.calls[0][1] as PrivateRequestOptions
    options.onUploadProgress!(10, 10)
    expect(queue.getSnapshot()[0]).toMatchObject({ state: 'confirming', progress: 99 })
    current = next; first.resolve(success('first')); await flush()
    expect(next).toHaveBeenCalledOnce()
    expect(queue.getSnapshot().map(item => item.state)).toEqual(['done', 'done'])
  })
  it('does not replay mutations automatically and keeps failure available for a manual retry', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(success('video'))
    const queue = new UploadQueue(() => request); const id = queue.enqueue({ publicId: 'video', title: 'Video', file: file() })
    await flush(); expect(queue.getSnapshot()[0].state).toBe('failed'); expect(request).toHaveBeenCalledTimes(1)
    queue.retry(id); await flush(); expect(queue.getSnapshot()[0].state).toBe('done')
  })
  it('cancels queued jobs and discards a late success after cancellation', async () => {
    const pending = deferred(); const request = vi.fn().mockReturnValue(pending.promise); const queue = new UploadQueue(() => request)
    const first = queue.enqueue({ publicId: 'one', title: 'One', file: file() }); const second = queue.enqueue({ publicId: 'two', title: 'Two', file: file() })
    queue.cancel(second); queue.cancel(first)
    expect((request.mock.calls[0][1] as PrivateRequestOptions).signal?.aborted).toBe(true)
    pending.resolve(success('one')); await flush()
    expect(queue.getSnapshot().map(item => item.state)).toEqual(['cancelled', 'cancelled']); expect(request).toHaveBeenCalledTimes(1)
  })
  it('clears file references and tasks on session disposal', async () => {
    const pending = deferred(); const request = vi.fn().mockReturnValue(pending.promise); const queue = new UploadQueue(() => request)
    queue.enqueue({ publicId: 'one', title: 'One', file: file() }); queue.reset()
    pending.resolve(success('one')); await flush(); expect(queue.getSnapshot()).toEqual([])
  })
})
