import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import I18nProvider from '../../i18n/I18nProvider'
import UploadProvider from './UploadProvider'
import { useUploads } from './UploadContext'
const mock = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('../auth/hooks/useAuth', () => ({ useAuth: () => ({ privateRequest: mock.request }) }))
afterEach(cleanup)
function Uploader() { const queue = useUploads(); return <><button onClick={() => queue.enqueue({ publicId: 'movie', title: 'Movie', file: new File(['data'], 'movie.mp4') })}>Upload</button><Link to="/dashboard">Dashboard</Link></> }
it('continues uploading after navigating away and only confirms success on the server response', async () => {
  let resolve!: (value: unknown) => void
  mock.request.mockReturnValue(new Promise(done => { resolve = done }))
  const user = userEvent.setup()
  render(<I18nProvider initialLocale="es"><MemoryRouter><UploadProvider><Routes><Route path="/" element={<Uploader/>}/><Route path="/dashboard" element={<h1>Dashboard ready</h1>}/></Routes></UploadProvider></MemoryRouter></I18nProvider>)
  await user.click(screen.getByRole('button', { name: 'Upload' }))
  await user.click(screen.getByRole('link', { name: 'Dashboard' }))
  expect(screen.getByRole('heading')).toHaveTextContent('Dashboard ready')
  expect(mock.request.mock.calls[0][1].signal.aborted).toBe(false)
  expect(screen.getByText(/^Subiendo/)).toBeInTheDocument()
  resolve({ status: 201, data: { data: { videoPublicId: 'movie', publicId: 'source' } } })
  await waitFor(() => expect(screen.getByText('Subida confirmada. El procesamiento continúa en el servidor.')).toBeInTheDocument())
})
