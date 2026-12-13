import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import type { ReactNode } from 'react'
import HomePage from '../../home/pages/HomePage'
import I18nProvider from '../../../i18n/I18nProvider'
import { PlaybackLive } from './PlaybackLive'
import { PlaybackSyncContext } from './PlaybackSyncContext'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'

const mock = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ privateRequest: mock.request, persistenceAvailable: true,
  state: { status: 'authenticated', user: { id: 42, roles: ['ROLE_USER'], preferences: { adultContentEnabled: false } } } }) }))
vi.mock('../../home/components/CatalogLayout', () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('../../admin/components/TagMultiSelect', () => ({ default: () => null }))
vi.mock('../../admin/api/seriesApi', () => ({ listTagOptions: async () => [], normalizeSeriesQuery: (params: URLSearchParams) => new URLSearchParams(params) }))
const catalog = (positionSeconds: number) => ({ featured: [], data: [], adultContentEnabled: false,
  pagination: { page: 1, pages: 1, total: 1, limit: 10 },
  continueWatching: [{ id: 1, title: 'Live series', videoPublicId: 'video', positionSeconds, duration: 600, seasonNumber: 1, episodeNumber: 1, thumbnail: null, poster: null }],
})
let live: PlaybackLive
beforeEach(() => { mock.request.mockReset(); mock.request.mockResolvedValue({ data: catalog(60) }); live = new PlaybackLive(mock.request as PrivateRequest); live.start(42) })
afterEach(() => { cleanup(); live.stop() })
it('refreshes Continue watching on live events and rejects an obsolete catalog response', async () => {
  render(<PlaybackSyncContext value={live}><I18nProvider initialLocale="es"><MemoryRouter><HomePage/></MemoryRouter></I18nProvider></PlaybackSyncContext>)
  await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10'))
  let resolveOld!: (value: unknown) => void
  mock.request.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
  act(() => { live.accept({ videoPublicId: 'video', sourcePublicId: 'source', revision: '2', positionSeconds: 120, completed: false, lastSessionPublicId: 'remote' }) })
  await waitFor(() => expect(resolveOld).toBeDefined())
  mock.request.mockResolvedValueOnce({ data: catalog(300) })
  act(() => { live.accept({ videoPublicId: 'video', sourcePublicId: 'source', revision: '3', positionSeconds: 300, completed: false, lastSessionPublicId: 'remote' }) })
  await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50'))
  await act(async () => { resolveOld({ data: catalog(120) }) })
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  const calls = mock.request.mock.calls.length
  act(() => { live.accept({ videoPublicId: 'video', sourcePublicId: 'source', revision: '2', positionSeconds: 120, completed: false, lastSessionPublicId: 'remote' }) })
  expect(mock.request).toHaveBeenCalledTimes(calls)
})
