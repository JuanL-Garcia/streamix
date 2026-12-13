/** Permite seleccionar un subtítulo externo y comunica su archivo al formulario de pistas. */
import { useId, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import VideoEditIcon from './VideoEditIcon'
export default function SubtitleUploadArea({
  file,
  disabled,
  onChange,
}: {
  file: File | null
  disabled: boolean
  onChange: (file: File | null) => void
}) {
  const { t } = useI18n()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="sr-only">
        {t('admin.subtitleFile')}
      </label>
      <input
        ref={input}
        id={id}
        type="file"
        accept=".srt,.vtt"
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          onChange(event.currentTarget.files?.[0] ?? null)
          event.currentTarget.value = ''
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (!disabled)
            onChange(event.dataTransfer.files.length === 1 ? event.dataTransfer.files[0] : null)
        }}
        className={[
          'flex min-h-24 w-full flex-wrap items-center gap-4 rounded-lg border border-dashed bg-streamix-background p-4 text-left text-sm',
          'focus-visible:outline-2 focus-visible:outline-streamix-accent disabled:opacity-50',
          dragging ? 'border-streamix-accent' : 'border-streamix-border',
        ].join(' ')}
      >
        <VideoEditIcon name="upload" className="size-8 shrink-0 text-streamix-accent" />
        <span className="min-w-0 flex-1">
          <span className="block">{t('admin.subtitleDrop')}</span>
          <span className="mt-1 block text-xs text-streamix-muted">
            {t('admin.subtitleFormats')}
          </span>
          {file && <span className="mt-2 block break-all text-streamix-accent">{file.name}</span>}
        </span>
        <span className="rounded-lg border border-streamix-border px-3 py-2 text-xs text-streamix-accent">
          {t('admin.selectTrackFile')}
        </span>
      </button>
    </div>
  )
}
