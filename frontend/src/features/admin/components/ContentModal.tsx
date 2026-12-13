/** Gestiona el diálogo de edición y su interacción con el foco y el cierre. */
import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../i18n/useI18n'

type Props = {
  title: string
  busy?: boolean
  onClose: () => void
  children: ReactNode
  wide?: boolean
  header?: ReactNode
  navigation?: ReactNode
  footer?: ReactNode
  leading?: ReactNode
  seasonLayout?: boolean
  locked?: boolean
}
export default function ContentModal({
  title,
  busy = false,
  onClose,
  children,
  wide = false,
  header,
  navigation,
  footer,
  leading,
  seasonLayout = false,
  locked = false,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement
    element?.showModal()
    return () => {
      element?.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  const { t } = useI18n()
  const close = (
    <button
      type="button"
      disabled={busy || locked}
      onClick={onClose}
      aria-label={t('admin.closeModal')}
      className="grid min-h-10 min-w-10 shrink-0 place-items-center rounded-lg border border-streamix-border
      text-streamix-muted hover:text-streamix-text focus-visible:outline-2 focus-visible:outline-streamix-accent disabled:opacity-50"
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    </button>
  )
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClick={(event) => {
        if (event.currentTarget === event.target && !busy && !locked) onClose()
      }}
      className={[
        'm-auto max-h-[90dvh] max-w-none rounded-xl border border-streamix-border bg-streamix-panel',
        'p-0 text-streamix-text backdrop:bg-black/75',
        wide
          ? seasonLayout
            ? 'w-[calc(100vw-1rem)] overflow-hidden sm:w-[min(94vw,1100px)] !border-streamix-accent'
            : 'w-[calc(100vw-1rem)] overflow-hidden sm:w-[min(90vw,1400px)]'
          : 'w-[min(48rem,calc(100vw-2rem))] overflow-y-auto',
      ].join(' ')}
    >
      {wide ? (
        <div className="flex max-h-[90dvh] flex-col">
          <header className="shrink-0 px-4 pt-3 sm:px-6">
            <div className="flex items-start justify-between gap-3">
              {leading}
              <div className="min-w-0 flex-1">
                <h2
                  id={id}
                  className={
                    seasonLayout ? 'text-xl font-semibold sm:text-2xl' : 'text-lg font-semibold'
                  }
                >
                  {title}
                </h2>
                {leading && header}
              </div>
              {close}
            </div>
            {!leading && header}
          </header>
          <div className="shrink-0 px-4 pt-3 sm:px-6" inert={locked}>
            {navigation}
          </div>
          <div
            data-testid="video-modal-body"
            className="min-h-0 flex-1 overflow-y-auto p-4 sm:px-6"
            inert={locked}
          >
            {children}
          </div>
          {footer && (
            <footer className="shrink-0 border-t border-streamix-border bg-streamix-panel px-4 py-3 sm:px-6">
              {footer}
            </footer>
          )}
        </div>
      ) : (
        <div className="p-4 sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-3">
            <h2 id={id} className="text-xl font-semibold">
              {title}
            </h2>
            {close}
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
