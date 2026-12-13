/** Presenta las pistas disponibles y cierra el selector al salir del foco de sus controles. */
import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'

export type TrackOption = {
  id: number
  label: string
}

type TrackSelectorProps = {
  emptyLabel: string
  label: string
  buttonClassName: string
  options: TrackOption[]
  selectedId: number
  onSelect: (id: number) => void
  children: ReactNode
  disabled?: boolean
}

export default function TrackSelector({
  label,
  emptyLabel,
  buttonClassName,
  options,
  selectedId,
  onSelect,
  children,
  disabled = false,
}: TrackSelectorProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      const selector = detailsRef.current

      if (selector?.open && event.target instanceof Node && !selector.contains(event.target)) {
        selector.open = false
      }
    }

    document.addEventListener('pointerdown', closeOutside, true)

    return () => {
      document.removeEventListener('pointerdown', closeOutside, true)
    }
  }, [])

  return (
    <details
      ref={detailsRef}
      className="streamix-track-selector"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          event.currentTarget.open = false
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary')?.focus()
          event.stopPropagation()
        }
      }}
    >
      <summary
        className={buttonClassName}
        aria-label={label}
        title={label}
        aria-disabled={disabled}
        onClick={(event) => {
          if (disabled) event.preventDefault()
        }}
      >
        {children}
      </summary>

      <div className="streamix-track-panel" role="group" aria-label={label}>
        <p className="streamix-track-title">{label}</p>

        {options.length === 0 && <p className="streamix-track-empty">{emptyLabel}</p>}

        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="streamix-track-option"
            aria-pressed={selectedId === option.id}
            onClick={(event) => {
              onSelect(option.id)

              const details = event.currentTarget.closest('details')

              if (details) {
                details.open = false
                details.querySelector('summary')?.focus()
              }
            }}
          >
            <span>{option.label}</span>

            {selectedId === option.id && (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m5 12 4 4L19 6" />
              </svg>
            )}
          </button>
        ))}
      </div>
    </details>
  )
}
