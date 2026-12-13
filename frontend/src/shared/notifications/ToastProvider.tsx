/** Centraliza avisos temporales y limpia sus temporizadores al retirarlos o desmontar el proveedor. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/useI18n'
import { ToastContext } from './ToastContext'
import type { ToastMessage } from './ToastContext'

type Item = ToastMessage & { id: number }

function Toast({ item, dismiss }: { item: Item; dismiss: (id: number) => void }) {
  const { t } = useI18n()
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(() => dismiss(item.id), 3000)
    return () => window.clearTimeout(timer)
  }, [item.id, paused, dismiss])
  let message = t(item.key)
  for (const [key, value] of Object.entries(item.params ?? {}))
    message = message.replaceAll('{' + key + '}', value)
  return (
    <li
      className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-streamix-accent/50
      bg-streamix-panel p-4 text-streamix-text shadow-lg"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false)
      }}
    >
      <svg
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0 text-streamix-accent"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="m7 12 3 3 7-7" />
      </svg>
      <p role="status" aria-atomic="true" className="min-w-0 flex-1 break-words text-sm">
        {message}
      </p>
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label={t('admin.dismissNotification')}
        className="grid size-8 shrink-0 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-streamix-accent"
      >
        <span aria-hidden="true">×</span>
      </button>
    </li>
  )
}

export default function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([])
  const nextId = useRef(0)
  const notify = useCallback((message: ToastMessage) => {
    const id = ++nextId.current
    setItems((previous) => [...previous.slice(-2), { ...message, id }])
  }, [])
  const dismiss = useCallback(
    (id: number) => setItems((previous) => previous.filter((item) => item.id !== id)),
    [],
  )
  return (
    <ToastContext.Provider value={notify}>
      {children}
      {items.length > 0 &&
        createPortal(
          <ol
            data-testid="toast-viewport"
            className="pointer-events-none fixed left-1/2 top-4 z-[1000]
        w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 space-y-3
        xl:bottom-4 xl:left-auto xl:right-4 xl:top-auto xl:translate-x-0"
          >
            {items.map((item) => (
              <Toast key={item.id} item={item} dismiss={dismiss} />
            ))}
          </ol>,
          document.body,
        )}
    </ToastContext.Provider>
  )
}
