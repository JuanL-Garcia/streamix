import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendMultipart } from './uploadTransport'
afterEach(() => vi.unstubAllGlobals())
function xhrFixture() {
  const xhr = { upload: { onprogress: null as null | ((event: unknown) => void) }, open: vi.fn(), setRequestHeader: vi.fn(), send: vi.fn(), abort: vi.fn(),
    onload: null as null | (() => void), onerror: null as null | (() => void), onabort: null as null | (() => void),
    status: 201, responseText: '{"data":{"publicId":"source"}}', responseURL: window.location.origin + '/api/upload',
    getAllResponseHeaders: () => 'Content-Type: application/json\r\nRetry-After: 30' }
  vi.stubGlobal('XMLHttpRequest', class { constructor() { return xhr } })
  return xhr
}
describe('Multipart upload transport', () => {
  it('sends the original FormData, forwards progress and keeps the server response', async () => {
    const xhr = xhrFixture(); const body = new FormData(); body.append('file', new File(['data'], 'video.mp4'))
    const progress = vi.fn(); const promise = sendMultipart(new URL('/api/upload', window.location.origin), 'POST', new Headers({ Authorization: 'Bearer test' }), body, undefined, progress)
    expect(xhr.send).toHaveBeenCalledWith(body)
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('authorization', 'Bearer test')
    xhr.upload.onprogress?.({ loaded: 5, total: 10, lengthComputable: true }); expect(progress).toHaveBeenCalledWith(5, 10)
    xhr.onload?.(); const response = await promise
    expect(response.status).toBe(201); expect(response.headers.get('Retry-After')).toBe('30')
    expect(await response.json()).toEqual({ data: { publicId: 'source' } })
  })
  it('aborts a live transfer when its authenticated request is cancelled', async () => {
    const xhr = xhrFixture(); const controller = new AbortController()
    const promise = sendMultipart(new URL('/api/upload', window.location.origin), 'POST', new Headers(), new FormData(), controller.signal, vi.fn())
    controller.abort(); await expect(promise).rejects.toMatchObject({ name: 'AbortError' })
    expect(xhr.abort).toHaveBeenCalledOnce(); expect(xhr.upload.onprogress).toBeNull()
  })
  it('refuses sending credentials to an external initial URL', () => {
    xhrFixture()
    expect(() => sendMultipart(new URL('https://external.example/api/upload'), 'POST', new Headers(), new FormData(), undefined, vi.fn())).toThrow('same-origin')
  })
})
