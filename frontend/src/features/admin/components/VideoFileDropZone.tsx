import { useId, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'

type Props = {
  file: File | null
  disabled?: boolean
  onChange: (file: File) => void
  onValidityChange: (invalid: boolean) => void
}
export default function VideoFileDropZone({ file, disabled = false, onChange, onValidityChange }: Props) {
  const { t } = useI18n()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [invalid, setInvalid] = useState(false)

  function choose(files: FileList | null) {
    if (disabled || !files?.length) return
    const next = files[0]
    const video = next.type.startsWith('video/') || /\.(mp4|mkv|mov|avi|webm|m4v|mpeg|mpg|ts|m2ts)$/i.test(next.name)
    if (files.length !== 1 || !video || next.size === 0 || next.size > 20 * 1024 ** 3 || Array.from(next.name).length > 255) {
      setInvalid(true)
      onValidityChange(true)
      return
    }
    setInvalid(false)
    onValidityChange(false)
    onChange(next)
  }

  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="block text-sm">{t('admin.videoFile')}</label>
      <input id={id} ref={input} type="file" disabled={disabled} tabIndex={-1}
        accept="video/*,.mkv,.mp4,.mov,.avi,.webm,.m4v,.mpeg,.mpg,.ts,.m2ts"
        aria-describedby={id + '-help'} className="sr-only"
        onChange={event => { choose(event.currentTarget.files); event.currentTarget.value = '' }} />
      <button type="button" disabled={disabled} aria-label={t('admin.videoFileAction')}
        aria-invalid={invalid || undefined} aria-describedby={id + '-help'}
        onClick={() => input.current?.click()}
        onDragOver={event => {
          event.preventDefault()
          if (!disabled && Array.from(event.dataTransfer.types).includes('Files')) {
            event.dataTransfer.dropEffect = 'copy'
            setDragging(true)
          }
        }}
        onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={event => { event.preventDefault(); event.stopPropagation(); setDragging(false); choose(event.dataTransfer.files) }}
        className={['flex min-h-36 w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-5 text-sm',
          'focus-visible:outline-2 focus-visible:outline-streamix-accent disabled:opacity-50 disabled:cursor-not-allowed',
          invalid ? 'border-rose-400' : dragging && !disabled
            ? 'border-streamix-accent bg-streamix-primary/15' : 'border-streamix-border bg-streamix-background'].join(' ')}>
        <svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4" />
        </svg>
        <span>{t('admin.videoDropHelp')}</span>
        {file && <span className="max-w-full break-all text-streamix-accent">{file.name}</span>}
      </button>
      <p id={id + '-help'} className="text-xs text-streamix-muted">{t('admin.videoFileHelp')}</p>
      {invalid && <p role="alert" className="text-sm text-rose-300">{t('admin.videoFileInvalid')}</p>}
    </div>
  )
}
