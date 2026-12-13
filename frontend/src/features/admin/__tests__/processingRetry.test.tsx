import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import I18nProvider from '../../../i18n/I18nProvider'
import ProcessingRetryButton from '../components/ProcessingRetryButton'
import { retryProcessing } from '../api/processingApi'
const { request, notify } = vi.hoisted(() => ({ request: vi.fn(), notify: vi.fn() }))
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ privateRequest: request }) }))
vi.mock('../../../shared/notifications/ToastContext', () => ({ useToast: () => notify }))
const id = 'job:11111111-1111-4111-8111-111111111111'
beforeEach(() => { request.mockReset(); notify.mockReset() })
it('reintenta la tarea precisa y pide refrescar sin modificar hermanas', async () => {
 request.mockResolvedValue({ status: 200, data: { data: { jobPublicId: id.slice(4), status: 'pending' } } })
 const queued = vi.fn()
 render(<I18nProvider initialLocale="es"><ProcessingRetryButton id={id} onQueued={queued} /></I18nProvider>)
 await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
 await waitFor(() => expect(queued).toHaveBeenCalledOnce())
 expect(request.mock.calls[0][0]).toBe('/api/admin/processing/' + id.slice(4) + '/retry')
 expect(request.mock.calls[0][1].method).toBe('POST')
 expect(notify).toHaveBeenCalledOnce()
})
it('error de contrato no indica éxito y permite reintentar', async () => {
 request.mockRejectedValue(new Error('conflict'))
 render(<I18nProvider initialLocale="en"><ProcessingRetryButton id={id} onQueued={vi.fn()} /></I18nProvider>)
 await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
 expect(await screen.findByRole('alert')).toBeVisible()
 expect(notify).not.toHaveBeenCalled()
 expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled()
})
it('rechaza identificadores de fuentes sin hacer peticiones', async () => {
 await expect(retryProcessing(request, 'source:' + id.slice(4), new AbortController().signal)).rejects.toThrow()
 expect(request).not.toHaveBeenCalled()
})
it('rechaza un éxito con respuesta malformada', async () => {
 request.mockResolvedValue({ status: 200, data: {} })
 await expect(retryProcessing(request, id, new AbortController().signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})

beforeEach(() => {
 Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.open=true}})
 Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(this:HTMLDialogElement){this.open=false}})
})
it('recuperar pide confirmación y cancelar no envía la petición',async()=>{
 const user=userEvent.setup()
 render(<I18nProvider initialLocale="es"><ProcessingRetryButton id={id} mode="recover" onQueued={vi.fn()}/></I18nProvider>)
 await user.click(screen.getByRole('button',{name:'Recuperar tarea'}))
 expect(screen.getByRole('dialog')).toHaveTextContent('no continúa desde el porcentaje anterior')
 expect(request).not.toHaveBeenCalled()
 await user.click(screen.getByRole('button',{name:'Cancelar'}))
 expect(request).not.toHaveBeenCalled()
})
it.each(['retry','failed','cancelled'] as const)('recuperación muestra resultado real: %s',async status=>{
 request.mockResolvedValue({status:200,data:{data:{jobPublicId:id.slice(4),status}}})
 const queued=vi.fn();const user=userEvent.setup()
 render(<I18nProvider initialLocale="es"><ProcessingRetryButton id={id} mode="recover" onQueued={queued}/></I18nProvider>)
 await user.click(screen.getByRole('button',{name:'Recuperar tarea'}))
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Recuperar tarea'}))
 await waitFor(()=>expect(queued).toHaveBeenCalledOnce())
 expect(request.mock.calls[0][0]).toBe('/api/admin/processing/'+id.slice(4)+'/recover')
 expect(notify).toHaveBeenCalledWith({key:status==='retry'?'admin.processingRecovered':status==='failed'?'admin.processingRecoveryExhausted':'admin.processingRecoveryCancelled'})
})
