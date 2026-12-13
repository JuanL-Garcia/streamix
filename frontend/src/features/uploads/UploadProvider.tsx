/** Conserva la cola durante la navegación y advierte si cerrar la pestaña interrumpe transferencias. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../auth/hooks/useAuth'
import { useI18n } from '../../i18n/useI18n'
import { UploadQueue } from './UploadQueue'
import { UploadContext } from './UploadContext'
const messages = {
  es: {
    title: 'Subidas de video',
    queued: 'En cola',
    uploading: 'Subiendo',
    confirming: 'Transferido; esperando confirmación del servidor',
    done: 'Subida confirmada. El procesamiento continúa en el servidor.',
    failed: 'No se confirmó la subida. Comprueba el video antes de reintentar.',
    cancelled:
      'Transferencia detenida en esta pestaña. Comprueba el video si ya se estaba confirmando.',
    cancel: 'Cancelar subida',
    retry: 'Reintentar subida',
    dismiss: 'Quitar aviso',
    warning:
      'Puedes navegar por Streamix. Mantén esta pestaña abierta; recargarla o cerrar sesión interrumpe las subidas.',
  },
  en: {
    title: 'Video uploads',
    queued: 'Queued',
    uploading: 'Uploading',
    confirming: 'Transferred; waiting for server confirmation',
    done: 'Upload confirmed. Processing continues on the server.',
    failed: 'Upload was not confirmed. Check the video before retrying.',
    cancelled: 'Transfer stopped in this tab. Check the video if confirmation was pending.',
    cancel: 'Cancel upload',
    retry: 'Retry upload',
    dismiss: 'Dismiss notice',
    warning:
      'You can browse Streamix. Keep this tab open; reloading or signing out interrupts uploads.',
  },
}
export default function UploadProvider({ children }: { children: ReactNode }) {
  const { privateRequest } = useAuth()
  const { locale } = useI18n()
  // La instancia permanece estable al navegar; las solicitudes usan la sesión vigente.
  const [queue] = useState(() => new UploadQueue(() => privateRequest))
  useEffect(() => queue.setRequest(() => privateRequest), [queue, privateRequest])
  const tasks = useSyncExternalStore(queue.subscribe, queue.getSnapshot)
  const pending = tasks.some((task) => ['queued', 'uploading', 'confirming'].includes(task.state))
  useEffect(() => () => queue.reset(), [queue])
  // La advertencia solo permanece activa mientras haya transferencias pendientes.
  useEffect(() => {
    if (!pending) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])
  const m = messages[locale]
  return (
    <UploadContext.Provider value={queue}>
      {children}
      {tasks.length > 0 && (
        <details
          open
          className="fixed bottom-4 right-4 z-50 w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-streamix-accent bg-streamix-panel p-4 text-streamix-text shadow-2xl"
        >
          <summary className="cursor-pointer text-sm font-semibold">
            {m.title} · {tasks.length}
          </summary>
          {pending && <p className="mt-3 text-xs text-streamix-muted">{m.warning}</p>}
          <ul className="mt-3 max-h-72 space-y-4 overflow-y-auto">
            {tasks.map((task) => (
              <li key={task.id} className="space-y-2 border-t border-streamix-border pt-3">
                <p className="break-words text-sm font-medium">{task.title}</p>
                <p className="break-all text-xs text-streamix-muted">{task.fileName}</p>
                <p role="status" className="text-xs">
                  {m[task.state]}
                  {task.state === 'uploading' && task.progress !== null
                    ? ' · ' + task.progress + '%'
                    : ''}
                </p>
                {['uploading', 'confirming'].includes(task.state) && (
                  <progress
                    aria-label={task.title}
                    max={100}
                    value={task.progress ?? undefined}
                    className="w-full accent-streamix-accent"
                  />
                )}
                <div className="flex gap-4 text-xs text-streamix-accent">
                  {['queued', 'uploading', 'confirming'].includes(task.state) ? (
                    <button onClick={() => queue.cancel(task.id)}>{m.cancel}</button>
                  ) : (
                    <>
                      {task.state === 'failed' && (
                        <button onClick={() => queue.retry(task.id)}>{m.retry}</button>
                      )}
                      <button onClick={() => queue.dismiss(task.id)}>{m.dismiss}</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </UploadContext.Provider>
  )
}
