/** Organiza las secciones de edición del episodio y conserva una pestaña activa. */
import type { KeyboardEvent } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import VideoEditIcon from './VideoEditIcon'
export type VideoTab = 'information' | 'segments' | 'audio' | 'subtitles'
const tabs: VideoTab[] = ['information', 'segments', 'audio', 'subtitles']
export default function VideoEditTabs({
  id,
  active,
  disabled,
  processingReady = true,
  onChange,
}: {
  id: string
  active: VideoTab
  disabled: boolean
  processingReady?: boolean
  onChange: (tab: VideoTab) => void
}) {
  const { t } = useI18n()
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const available = processingReady ? tabs : tabs.filter((tab) => tab === 'information')
    index = available.indexOf(tabs[index])
    let next: number
    if (event.key === 'ArrowRight') next = (index + 1) % available.length
    else if (event.key === 'ArrowLeft') next = (index + available.length - 1) % available.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = available.length - 1
    else return
    event.preventDefault()
    onChange(available[next])
    document.getElementById(id + '-tab-' + available[next])?.focus()
  }
  return (
    <div
      role="tablist"
      aria-label={t('admin.videoEditSections')}
      className="grid grid-cols-4 border-b border-streamix-border bg-streamix-background"
    >
      {tabs.map((tab, index) => (
        <button
          key={tab}
          id={id + '-tab-' + tab}
          type="button"
          role="tab"
          aria-selected={active === tab}
          aria-controls={id + '-panel-' + tab}
          tabIndex={active === tab ? 0 : -1}
          disabled={disabled || (!processingReady && tab !== 'information')}
          onKeyDown={(event) => keyboard(event, index)}
          onClick={() => onChange(tab)}
          className={[
            'flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 border-b-4 px-1 py-2 !text-xs focus-visible:outline-2 focus-visible:outline-streamix-accent sm:flex-row sm:gap-2 sm:!text-sm',
            active === tab
              ? 'rounded-t-lg border-streamix-primary bg-streamix-primary/15 text-streamix-accent'
              : 'border-transparent text-streamix-muted enabled:hover:bg-streamix-panel-soft disabled:cursor-not-allowed disabled:opacity-40',
          ].join(' ')}
        >
          <VideoEditIcon name={tab} />
          <span>
            {t(
              ('admin.tab' + tab[0].toUpperCase() + tab.slice(1)) as
                | 'admin.tabInformation'
                | 'admin.tabSegments'
                | 'admin.tabAudio'
                | 'admin.tabSubtitles',
            )}
          </span>
        </button>
      ))}
    </div>
  )
}
