/** Actualiza la cola visible y evita aplicar resultados que ya no corresponden a la consulta. */
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/hooks/useAuth'
import { useI18n } from '../../../i18n/useI18n'
import { useToast } from '../../../shared/notifications/ToastContext'
import { loadProcessingQueue } from '../api/processingApi'
import type { ProcessingPage, ProcessingFilter } from '../api/processingApi'
function isHidden() {
  return document.visibilityState === 'hidden'
}
export function useProcessingQueue() {
  const { locale, t } = useI18n()
  const { state, privateRequest } = useAuth()
  const owner = state.status === 'authenticated' ? state.user.id : null
  const notify = useToast()
  const [filter, changeFilter] = useState<ProcessingFilter>('all')
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const key = String(owner) + '|' + locale + '|' + filter + '|' + page + '|' + attempt
  const [result, setResult] = useState<{
    key: string
    data: ProcessingPage | null
    error: boolean
  } | null>(null)

  useEffect(() => {
    if (owner === null) return
    let disposed = false
    let pending = false
    let timer: number | undefined
    let controller: AbortController | null = null
    let previous: Map<string, string> | null = null

    // Evita consultas superpuestas y suspende el sondeo cuando la pestaña está oculta.
    async function refresh() {
      window.clearTimeout(timer)
      if (disposed || pending || isHidden()) return
      if (!navigator.onLine) {
        timer = window.setTimeout(refresh, 5000)
        return
      }
      pending = true
      controller = new AbortController()
      try {
        const data = await loadProcessingQueue(
          privateRequest,
          locale,
          page,
          controller.signal,
          filter,
        )
        if (disposed) return
        const changes =
          previous === null
            ? []
            : data.data.filter(
                (row) => previous!.has(row.id) && previous!.get(row.id) !== row.status,
              )
        previous = new Map(data.data.map((row) => [row.id, row.status]))
        setResult({ key, data, error: false })
        if (changes.length === 1)
          notify({
            key: 'admin.processingChanged',
            params: {
              name: changes[0].title || changes[0].filename || t('admin.seriesUntitled'),
            },
          })
        else if (changes.length > 1)
          notify({ key: 'admin.processingChanges', params: { count: String(changes.length) } })
      } catch {
        if (!disposed && !controller.signal.aborted)
          setResult((last) => ({
            key,
            data: last?.key === key ? last.data : null,
            error: true,
          }))
      } finally {
        pending = false
        if (!disposed && !isHidden()) timer = window.setTimeout(refresh, 5000)
      }
    }
    function visible() {
      window.clearTimeout(timer)
      if (!isHidden()) void refresh()
    }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', visible)
    void refresh()
    // Cancela la consulta y el temporizador antes de cambiar de usuario, idioma o filtros.
    return () => {
      disposed = true
      controller?.abort()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', visible)
    }
  }, [privateRequest, owner, locale, page, filter, key, notify, t])

  const current = result?.key === key ? result : null
  const data = current?.data

  const summary = result?.key.startsWith(String(owner) + '|' + locale + '|')
    ? result.data?.summary
    : undefined
  return {
    data,
    summary,
    current,
    page,
    setPage,
    filter,
    setFilter: (value: ProcessingFilter) => {
      changeFilter(value)
      setPage(1)
    },
    refresh: () => setAttempt((value) => value + 1),
  }
}
