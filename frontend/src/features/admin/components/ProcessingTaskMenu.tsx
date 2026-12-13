/** Ofrece las acciones permitidas de cada trabajo sin confundir recuperación y reintento. */
import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import type { ProcessingItem } from '../api/processingApi'
import ProcessingRetryButton from './ProcessingRetryButton'
export default function ProcessingTaskMenu({
  row,
  expanded,
  onDetails,
  refresh,
}: {
  row: ProcessingItem
  expanded: boolean
  onDetails: () => void
  refresh: () => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (root.current?.querySelector('dialog[open]')) return
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (root.current?.querySelector('dialog[open]')) return
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div
      ref={root}
      className="relative"
      onBlur={(event) => {
        if (
          !event.currentTarget.querySelector('dialog[open]') &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false)
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={
          t('admin.processingOptions') +
          ': ' +
          (row.title || row.filename || t('admin.seriesUntitled'))
        }
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="grid min-h-9 min-w-9 place-items-center rounded-lg border border-streamix-border text-streamix-muted hover:border-streamix-accent hover:text-streamix-accent focus-visible:outline-2 focus-visible:outline-streamix-accent"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="currentColor">
          <circle cx="5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="19" cy="12" r="1.7" />
        </svg>
      </button>
      {open && (
        <div
          id={id}
          className="absolute right-0 top-10 z-20 w-48 rounded-xl border border-streamix-border bg-streamix-panel p-2 shadow-xl"
        >
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => {
              onDetails()
              setOpen(false)
              trigger.current?.focus()
            }}
            className="min-h-10 w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-streamix-panel-soft focus-visible:outline-2 focus-visible:outline-streamix-accent"
          >
            {t(expanded ? 'admin.processingHideDetails' : 'admin.processingViewDetails')}
          </button>
          {row.canRecover === true && (
            <ProcessingRetryButton compact id={row.id} mode="recover" onQueued={refresh} />
          )}
          {row.canRetry === true && (
            <ProcessingRetryButton compact id={row.id} onQueued={refresh} />
          )}
        </div>
      )}
    </div>
  )
}
