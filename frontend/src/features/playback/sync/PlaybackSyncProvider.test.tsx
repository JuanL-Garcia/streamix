import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PlaybackSyncProvider from './PlaybackSyncProvider'
const mock = vi.hoisted(() => ({ userId: 42 as number | null, request: vi.fn() }))
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ privateRequest: mock.request,
  state: mock.userId === null ? { status: 'anonymous', user: null } : { status: 'authenticated', user: { id: mock.userId } } }) }))
class Events {
  static instances: Events[] = []
  close = vi.fn()
  constructor() { Events.instances.push(this) }
}
beforeEach(() => {
  Events.instances = []; mock.userId = 42
  vi.stubGlobal('EventSource', Events)
  mock.request = vi.fn().mockImplementation(async () => ({ data: { data: { hubUrl: '/.well-known/mercure', topic: `urn:user:${mock.userId}:playback`, expiresAt: new Date(Date.now() + 300000).toISOString(), renewAfterSeconds: 240 } } }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it('keeps the connection across credential renewals and closes it on logout', async () => {
  const view = render(<PlaybackSyncProvider><p>player</p></PlaybackSyncProvider>)
  await waitFor(() => expect(Events.instances).toHaveLength(1))
  mock.request = vi.fn(mock.request.getMockImplementation())
  view.rerender(<PlaybackSyncProvider><p>renewed</p></PlaybackSyncProvider>)
  expect(Events.instances).toHaveLength(1)
  expect(Events.instances[0].close).not.toHaveBeenCalled()
  mock.userId = null
  view.rerender(<PlaybackSyncProvider><p>logged out</p></PlaybackSyncProvider>)
  expect(Events.instances[0].close).toHaveBeenCalledOnce()
})
it('closes the previous private subscription when switching users', async () => {
  const view = render(<PlaybackSyncProvider><p>first</p></PlaybackSyncProvider>)
  await waitFor(() => expect(Events.instances).toHaveLength(1))
  mock.userId = 99
  view.rerender(<PlaybackSyncProvider><p>second</p></PlaybackSyncProvider>)
  await waitFor(() => expect(Events.instances).toHaveLength(2))
  expect(Events.instances[0].close).toHaveBeenCalledOnce()
  view.unmount()
  expect(Events.instances[1].close).toHaveBeenCalledOnce()
})
