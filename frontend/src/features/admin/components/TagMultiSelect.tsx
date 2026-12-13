import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import type { TagOption } from '../api/seriesApi'

type TagMultiSelectProps = {
  options: TagOption[]
  defaultValue: string[]
  loading?: boolean
  error?: boolean
  value?: string[]
  onChange?: (value: string[]) => void
  disabled?: boolean
  showSelected?: boolean
}

export default function TagMultiSelect({
  options,
  defaultValue,
  loading = false,
  error = false,
  value,
  onChange,
  disabled = false,
  showSelected = false,
}: TagMultiSelectProps) {
  const { locale, t, formatNumber } = useI18n()
  const [search, setSearch] = useState('')
  const id = useId()
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const [internalSelected, setSelected] = useState(() => [...new Set(defaultValue)])
  const selected = value ?? internalSelected
  const selectedSet = useMemo(() => new Set(selected), [selected])
  function changeSelection(next: string[]) {
    if (value === undefined) setSelected(next)
    onChange?.(next)
  }

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      const details = detailsRef.current
      if (details && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  // Conserva también selecciones sin aplicar cuando cambian/cargan las opciones.
  const items = useMemo(() => {
    const map = new Map(options.map(option => [option.code, option]))
    for (const code of selected) {
      if (!map.has(code)) map.set(code, { code, name: code })
    }
    const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true })
    return [...map.values()].sort((a, b) =>
      collator.compare(a.name || a.code, b.name || b.code) || collator.compare(a.code, b.code))
  }, [options, selected, locale])

  const normalize = (value: string) => value.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase(locale)
  const term = normalize(search.trim())
  const matches = (item: TagOption) => normalize(item.name || item.code).includes(term)
  const visibleItems = items.filter(matches)
  const visibleCodes = new Set(visibleItems.map(item => item.code))

  const caption = selected.length === 0
    ? t(showSelected ? 'admin.selectTags' : 'admin.all')
    : selected.length === 1
      ? items.find(item => item.code === selected[0])?.name || selected[0]
      : t('admin.tagsSelected').replace('{count}', formatNumber(selected.length))

  return (
    <div className="min-w-0">
      <span id={`${id}-label`} className="mb-2 block text-sm">
        {t('admin.tagFilter')}
      </span>

      <details
        ref={detailsRef}
        className="group relative min-w-0"
        onKeyDown={event => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary')?.focus()
            event.stopPropagation()
          }
        }}
        onBlur={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
            event.currentTarget.open = false
          }
        }}
      >
        <summary
          aria-disabled={disabled}
          onClick={event => { if (disabled) event.preventDefault() }}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-controls={`${id}-options`}
          className="flex min-h-11 min-w-0 cursor-pointer list-none items-center
            justify-between gap-3 rounded-xl border border-streamix-border
            bg-streamix-background px-3 py-2 text-sm
            focus-visible:outline-2 focus-visible:outline-streamix-accent
            [&::-webkit-details-marker]:hidden"
        >
          <span id={`${id}-value`} className="min-w-0 truncate" title={caption}>
            {caption}
          </span>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"
            className="size-4 shrink-0 text-streamix-muted group-open:rotate-180"
            stroke="currentColor" strokeWidth="1.5">
            <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>

        <div
          id={`${id}-options`}
          role="group"
          aria-labelledby={`${id}-label`}
          aria-busy={loading}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-60
            overflow-y-auto overscroll-contain rounded-xl border
            border-streamix-border bg-streamix-panel p-2
            shadow-[0_12px_24px_rgba(0,0,0,0.3)]"
        >
          <div className="sticky -top-2 z-10 bg-streamix-panel pb-2 pt-1">
            <label htmlFor={id + '-search'} className="sr-only">
              {t('admin.tagSearch')}
            </label>
            <input
              id={id + '-search'}
              type="search"
              disabled={disabled}
              value={search}
              onChange={event => setSearch(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') event.preventDefault()
              }}
              placeholder={t('admin.tagSearch')}
              className="min-h-11 w-full min-w-0 rounded-lg border
                border-streamix-border bg-streamix-background px-3 text-sm
                focus-visible:outline-2 focus-visible:outline-streamix-accent"
            />
          </div>
          {!loading && !error && items.length > 0 && visibleItems.length === 0 && (
            <p role="status" className="px-2 py-2 text-sm text-streamix-muted">
              {t('admin.tagSearchEmpty')}
            </p>
          )}
          {(loading || error || items.length === 0) && (
            <p className="px-2 py-2 text-sm text-streamix-muted" role="status">
              {t(loading ? 'admin.tagsLoading' : error ? 'admin.tagLoadFailed' : 'admin.tagsEmpty')}
            </p>
          )}
          {visibleItems.map(item => (
            <label key={item.code}
              className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg
                px-2 py-2 text-sm hover:bg-streamix-panel-soft
                focus-within:outline-2 focus-within:outline-streamix-accent">
              <input
                type="checkbox"
                disabled={disabled}
                name="tag"
                value={item.code}
                checked={selectedSet.has(item.code)}
                onChange={event => {
                  const checked = event.currentTarget.checked
                  changeSelection(checked
                    ? [...selected, item.code]
                    : selected.filter(code => code !== item.code))
                }}
                className="size-4 shrink-0 accent-streamix-primary"
              />
              <span className="min-w-0 break-words">{item.name || item.code}</span>
            </label>
          ))}
          {items.filter(item => selectedSet.has(item.code) && !visibleCodes.has(item.code)).map(item => (
            <input key={item.code} type="hidden" name="tag" value={item.code} disabled={disabled} />
          ))}
        </div>
      </details>
      {showSelected && (
        <div className="mt-3 flex min-h-11 flex-wrap gap-2 rounded-xl border border-streamix-border p-2"
          aria-label={t('admin.selectedTags')}>
          {selected.length === 0 && <p className="p-1 text-xs text-streamix-muted">{t('admin.noSelectedTags')}</p>}
          {items.filter(item => selectedSet.has(item.code)).map(item => (
            <button key={item.code} type="button" disabled={disabled}
              aria-label={t('admin.removeTag').replace('{name}', item.name || item.code)}
              onClick={() => changeSelection(selected.filter(code => code !== item.code))}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-streamix-border
                bg-streamix-primary/15 px-2 text-xs focus-visible:outline-2 focus-visible:outline-streamix-accent">
              {item.name || item.code}<span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
