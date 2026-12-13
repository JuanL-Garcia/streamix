import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'

type PosterUploadFieldProps = {
  file: File | null
  currentUrl: string | null
  disabled?: boolean
  onChange: (file: File | null) => void
  onValidityChange?: (invalid: boolean) => void
  error?: string
  label?: string
  seriesLayout?: boolean
  seasonNumber?: number
  onRemove?: () => void
}

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

export default function PosterUploadField({
  file, currentUrl, disabled = false, onChange, onValidityChange, error, label, seasonNumber, onRemove, seriesLayout = false,
}: PosterUploadFieldProps) {
  const { t } = useI18n()
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url)
  }, [preview])

  const source = file ? preview?.file === file ? preview.url : null : currentUrl
  const description = [id + '-help', invalid || error ? id + '-error' : '']
    .filter(Boolean).join(' ')

  function selectFiles(files: FileList | null) {
    if (disabled || !files?.length) return
    const selected = files[0]
    if (files.length !== 1 || !allowedTypes.has(selected.type) ||
      selected.size === 0 || selected.size > 5 * 1024 * 1024) {
      setInvalid(true)
      onValidityChange?.(true)
      return
    }
    setInvalid(false)
    onValidityChange?.(false)
    setPreview({ file: selected, url: URL.createObjectURL(selected) })
    onChange(selected)
  }

  return (
    <div className={seriesLayout ? "grid min-w-0 gap-3 sm:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]" : "min-w-0 space-y-3"}>
      <label htmlFor={id} className={!seriesLayout && seasonNumber === undefined ? "block text-sm font-medium text-streamix-muted" : "sr-only"}>
        {label ?? t('admin.posterFile')}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled}
        tabIndex={-1}
        aria-invalid={invalid || !!error || undefined}
        aria-describedby={description}
        onChange={event => {
          selectFiles(event.currentTarget.files)
          // Permite volver a seleccionar el mismo archivo tras un rechazo.
          event.currentTarget.value = ''
        }}
        className="sr-only"
      />
      {(seriesLayout || seasonNumber !== undefined) && source && failedUrl !== source && <div className={"relative mx-auto w-full max-w-72 overflow-hidden rounded-xl border border-streamix-accent " + (seriesLayout ? "sm:row-span-2" : "")}>
        <img src={source} alt={t('admin.posterSelectedPreview')} referrerPolicy="no-referrer" draggable={false}
          onError={() => setFailedUrl(source)} className="aspect-[2/3] w-full object-cover" />
        {!seriesLayout && <div aria-hidden="true" className="absolute left-3 top-3 rounded-xl bg-streamix-background/90 px-3 py-2 text-center">
          <p className="text-[10px] uppercase text-streamix-accent">{t('admin.videoSeasonLabel')}</p>
          <p className="text-3xl font-semibold">{String(seasonNumber || 1).padStart(2, '0')}</p>
        </div>}
        <div className="absolute inset-x-0 bottom-0 flex flex-wrap justify-center gap-2 bg-gradient-to-t from-black/90 to-transparent p-3 pt-8">
          <button type="button" disabled={disabled} onClick={() => inputRef.current?.click()}
            className="min-h-10 rounded-lg border border-streamix-border bg-streamix-panel/95 px-3 !text-xs">{t('admin.seasonPosterChange')}</button>
          {onRemove && <button type="button" disabled={disabled} onClick={() => {
            setPreview(null); setInvalid(false); onValidityChange?.(false); onRemove()
          }} className="min-h-10 rounded-lg border border-rose-400 bg-streamix-background/90 px-3 !text-xs text-rose-300">{t('admin.seasonPosterRemove')}</button>}
        </div>
      </div>}
      {seriesLayout && (!source || failedUrl === source) && <div aria-hidden="true" className="mx-auto grid aspect-[2/3] w-full max-w-72 place-items-center rounded-xl border border-streamix-border bg-streamix-background text-streamix-accent sm:row-span-2">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M8 8h.01" /></svg>
      </div>}
      <button
        type="button"
        disabled={disabled}
        aria-label={t('admin.posterDropAction')}
        aria-describedby={description}
        aria-invalid={invalid || !!error || undefined}
        onClick={() => inputRef.current?.click()}
        onDragOver={event => {
          event.preventDefault()
          if (!disabled && Array.from(event.dataTransfer.types).includes('Files')) {
            event.dataTransfer.dropEffect = 'copy'
            setDragging(true)
          }
        }}
        onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={event => {
          event.preventDefault()
          event.stopPropagation()
          setDragging(false)
          selectFiles(event.dataTransfer.files)
        }}
        className={[
          'flex w-full min-w-0 flex-col items-center gap-4 rounded-xl border-2',
          'border-dashed p-4 text-center text-sm',
          seriesLayout ? 'justify-center border-streamix-accent/70 !text-sm sm:h-full' : '',
          'focus-visible:outline-2 focus-visible:outline-offset-2',
          'focus-visible:outline-streamix-accent disabled:cursor-not-allowed disabled:opacity-60',
          invalid || error ? 'border-rose-400'
            : dragging && !disabled ? 'border-streamix-accent bg-streamix-primary/15'
              : 'border-streamix-border bg-streamix-background enabled:hover:border-streamix-accent',
        ].join(' ')}
      >
        {!seriesLayout && seasonNumber === undefined && source && failedUrl !== source ? (
          <img src={source} alt={t('admin.posterSelectedPreview')}
            referrerPolicy="no-referrer" draggable={false}
            onError={() => setFailedUrl(source)}
            className="mx-auto aspect-[2/3] w-full max-w-52 rounded-lg object-contain" />
        ) : (
          <span className={"flex items-center justify-center text-streamix-accent " + (seasonNumber === undefined && !seriesLayout ? "min-h-36" : "min-h-12")}>
            <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4" />
            </svg>
          </span>
        )}
        {source && failedUrl === source && (
          <span className="text-streamix-muted">{t('admin.seriesPosterFailed')}</span>
        )}
        <span className={seasonNumber === undefined ? "text-streamix-accent" : "!text-sm text-streamix-accent"}>{t('admin.posterDropHelp')}</span>
        {seriesLayout && <span className="rounded-lg border border-streamix-accent bg-streamix-primary px-4 py-2 text-sm font-semibold text-white">{t('admin.seriesSelectPoster')}</span>}
        {file && <span className="max-w-full break-all text-xs text-streamix-muted">{file.name}</span>}
      </button>
      <p id={id + '-help'} className="text-xs leading-relaxed text-streamix-muted">
        {t('admin.posterFileHelp')}
      </p>
      {(invalid || error) && (
        <p id={id + '-error'} role="alert" className={"text-sm text-rose-300 " + (seriesLayout ? "sm:col-span-2" : "")}>
          {invalid ? t('admin.posterFileInvalid') : error}
        </p>
      )}
    </div>
  )
}
