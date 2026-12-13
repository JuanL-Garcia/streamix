import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import DeleteContentButton from '../components/DeleteContentButton'
import { deletionWarning } from '../api/contentDeletionApi'
import { adminMessages } from '../../../i18n/messages/admin'

const { request, notify } = vi.hoisted(() => ({ request: vi.fn(), notify: vi.fn() }))
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ privateRequest: request }) }))
vi.mock('../../../shared/notifications/ToastContext', () => ({ useToast: () => notify }))
const a = adminMessages.es
const deleted = vi.fn()
beforeEach(() => {
 request.mockReset(); notify.mockReset(); deleted.mockReset()
 Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.open = true } })
 Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function(this: HTMLDialogElement) { this.open = false } })
})
function mount(kind: 'series' | 'seasons' | 'videos', locale: 'es' | 'en' = 'es') {
 return render(<I18nProvider initialLocale={locale}><DeleteContentButton kind={kind} id={7} name="Prueba" onDeleted={deleted} /></I18nProvider>)
}
function writes() { return request.mock.calls.filter(([, options]) => options.method === 'DELETE') }
it.each(['series', 'seasons'] as const)('obtiene advertencia real de %s antes de confirmar', async kind => {
 request.mockImplementation(async (_path, options) => options.method === 'DELETE'
  ? { status: 200, data: { data: null } }
  : { status: 200, data: { data: { id: 7, confirmationMessage: 'Advertencia Symfony: se eliminarán 4 videos.', videoCount: 4, seasonCount: 2 } } })
 const user = userEvent.setup(); mount(kind)
 await user.click(screen.getByRole('button'))
 expect(await screen.findByText('Advertencia Symfony: se eliminarán 4 videos.')).toBeVisible()
 expect(request.mock.calls[0][0]).toBe('/api/' + kind + '/7/deletion-preview?locale=es')
 expect(writes()).toHaveLength(0)
 await user.click(screen.getByRole('button', { name: a.deleteContent }))
 await waitFor(() => expect(deleted).toHaveBeenCalledOnce())
 expect(writes()[0][0]).toBe('/api/' + kind + '/7')
 expect(notify).toHaveBeenCalledWith({ key: 'admin.deleteContentDone' })
})
it('cancelar no elimina y reabrir vuelve a consultar', async () => {
 request.mockResolvedValue({ status: 200, data: { data: { id: 7, confirmationMessage: 'Advertencia', videoCount: 0, seasonCount: 0 } } })
 const user = userEvent.setup(); mount('series')
 await user.click(screen.getByRole('button'))
 await screen.findByText('Advertencia')
 await user.click(screen.getByRole('button', { name: a.seriesCancel }))
 expect(writes()).toHaveLength(0)
 await user.click(screen.getByRole('button'))
 await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
})
it('bloquea DELETE si falla la advertencia y permite reintentar', async () => {
 request.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ status: 200, data: { data: { id: 7, confirmationMessage: 'Confirmación', videoCount: 0 } } })
 const user = userEvent.setup(); mount('seasons')
 await user.click(screen.getByRole('button'))
 expect(await screen.findByRole('alert')).toHaveTextContent(a.deleteWarningFailed)
 expect(screen.getByRole('button', { name: a.deleteContent })).toBeDisabled()
 await user.click(screen.getByRole('button', { name: a.retry }))
 await screen.findByText('Confirmación')
 expect(writes()).toHaveLength(0)
 expect(screen.getByRole('button', { name: a.deleteContent })).toBeEnabled()
})
it('video pide confirmación local sin consultar preview', async () => {
 request.mockResolvedValue({ status: 204, data: null })
 const user = userEvent.setup(); mount('videos')
 await user.click(screen.getByRole('button'))
 expect(screen.getByText(a.deleteVideoConfirm)).toBeVisible()
 expect(request).not.toHaveBeenCalled()
 await user.click(screen.getByRole('button', { name: a.deleteContent }))
 await waitFor(() => expect(deleted).toHaveBeenCalledOnce())
 expect(writes()).toHaveLength(1)
 expect(request.mock.calls[0][0]).toBe('/api/videos/7')
})
it('un error de DELETE conserva la confirmación y no notifica éxito', async () => {
 request.mockRejectedValue(new Error('forbidden'))
 const user = userEvent.setup(); mount('videos')
 await user.click(screen.getByRole('button'))
 await user.click(screen.getByRole('button', { name: a.deleteContent }))
 expect(await screen.findByRole('alert')).toHaveTextContent(a.deleteContentFailed)
 expect(deleted).not.toHaveBeenCalled(); expect(notify).not.toHaveBeenCalled()
})
it('video muestra confirmación inglesa', async () => {
 const user = userEvent.setup(); mount('videos', 'en')
 await user.click(screen.getByRole('button'))
 expect(screen.getByText(adminMessages.en.deleteVideoConfirm)).toBeVisible()
})
it.each([
 { id: 8, videoCount: 0, seasonCount: 0, confirmationMessage: 'wrong identity' },
 { id: 7, videoCount: -1, seasonCount: 0, confirmationMessage: 'invalid count' },
 { id: 7, videoCount: 1, confirmationMessage: 'missing seasons' },
 { id: 7, videoCount: 0, seasonCount: 0, confirmationMessage: '' },
])('rechaza advertencias incompletas o de otro registro', async data => {
 request.mockResolvedValue({ status: 200, data: { data } })
 await expect(deletionWarning(request, 'series', 7, 'es', new AbortController().signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})
