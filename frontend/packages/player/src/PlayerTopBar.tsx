/** Agrupa retorno, configuración y pantalla completa usando las acciones del reproductor. */
import { useEffect, useRef } from 'react'

type Props = {
  visible: boolean
  autoNext: boolean
  fullscreen: boolean
  fullscreenSupported: boolean
  onBack: () => void
  onAutoNextChange: (enabled: boolean) => void
  onToggleFullscreen: () => void
  labels: {
    back: string
    settings: string
    autoNext: string
    enterFullscreen: string
    exitFullscreen: string
  }
}

export default function PlayerTopBar({
  visible,
  autoNext,
  fullscreen,
  fullscreenSupported,
  onBack,
  onAutoNextChange,
  onToggleFullscreen,
  labels,
}: Props) {
  const settingsRef = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        settingsRef.current &&
        !settingsRef.current.contains(event.target)
      )
        settingsRef.current.open = false
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [])
  return (
    <div
      className="streamix-player-controls streamix-player-topbar"
      data-visible={visible}
      aria-hidden={!visible}
      inert={!visible}
    >
      <button
        type="button"
        className="streamix-top-button"
        aria-label={labels.back}
        title={labels.back}
        onClick={onBack}
      >
        <svg
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m14 5-7 7 7 7M7 12h14" />
        </svg>
      </button>
      <div className="streamix-top-actions">
        <details
          ref={settingsRef}
          className="streamix-player-settings"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              event.currentTarget.open = false
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              event.currentTarget.open = false
              event.currentTarget.querySelector('summary')?.focus()
            }
          }}
        >
          <summary
            className="streamix-top-button"
            aria-label={labels.settings}
            title={labels.settings}
          >
            <svg
              viewBox="0 0 24 24"
              width="24"
              height="24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path
                d="m9 3-.7 2.3-2 .9L4 5.7 2.5 8.3 4 10v2l-1.5 1.7L4 16.3l2.3-.5 2 .9L9 19h3l.7-2.3 2-.9 2.3.5 1.5-2.6L17 12v-2l1.5-1.7L17 5.7l-2.3.5-2-.9L12 3Z"
                transform="translate(1.5 1)"
              />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </summary>
          <div className="streamix-settings-panel">
            <label>
              <span>{labels.autoNext}</span>
              <input
                type="checkbox"
                role="switch"
                checked={autoNext}
                onChange={(event) => onAutoNextChange(event.currentTarget.checked)}
              />
            </label>
          </div>
        </details>
        <button
          type="button"
          className="streamix-top-button"
          disabled={!fullscreenSupported}
          aria-label={fullscreen ? labels.exitFullscreen : labels.enterFullscreen}
          title={fullscreen ? labels.exitFullscreen : labels.enterFullscreen}
          aria-pressed={fullscreen}
          onClick={onToggleFullscreen}
        >
          <svg
            viewBox="0 0 24 24"
            width="24"
            height="24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path
              d={
                fullscreen
                  ? 'M3 9h6V3m12 6h-6V3M3 15h6v6m12-6h-6v6'
                  : 'M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6'
              }
            />
          </svg>
        </button>
      </div>
    </div>
  )
}
