import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import { posterUrl } from '../catalog'
import type { CatalogSeries, ContinueItem } from '../catalog'

type Props = {
  items: ContinueItem[]
  onChoose: (series: CatalogSeries) => void
}

export default function ContinueWatchingCarousel({ items, onChoose }: Props) {
  const { t } = useI18n()
  const headingId = useId()
  const trackId = useId()
  const track = useRef<HTMLDivElement>(null)
  const [overflowing, setOverflowing] = useState(false)

  useEffect(() => {
    const viewport = track.current
    if (!viewport) return
    const measure = () => setOverflowing(viewport.scrollWidth > viewport.clientWidth + 1)
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(viewport)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [items.length])

  /**
   * Desplaza una tarjeta y vuelve al extremo opuesto al terminar la lista.
   * @param direction Sentido del avance: -1 para retroceder y 1 para avanzar.
   * @returns No devuelve ningún valor.
   */
  function move(direction: -1 | 1) {
    const viewport = track.current
    if (!viewport) return
    const maximum = viewport.scrollWidth - viewport.clientWidth
    if (maximum <= 1) return
    const cards = viewport.children
    const first = cards[0]?.getBoundingClientRect()
    const second = cards[1]?.getBoundingClientRect()
    const step = first && second ? second.left - first.left : viewport.clientWidth
    const current = Math.max(0, Math.min(maximum, viewport.scrollLeft))
    const target = direction === 1
      ? current >= maximum - 2 ? 0 : Math.min(maximum, current + step)
      : current <= 2 ? maximum : Math.max(0, current - step)
    viewport.scrollTo({
      left: target,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }

  return <section className="catalog-section" aria-labelledby={headingId}>
    <div className="catalog-continue-heading">
      <h2 id={headingId} className="catalog-section-title">{t('catalog.continue')}</h2>
      {overflowing && items.length > 1 && <div className="catalog-continue-arrows">
        <button type="button" className="catalog-continue-arrow" aria-label={t('catalog.continuePrevious')} aria-controls={trackId} onClick={() => move(-1)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <button type="button" className="catalog-continue-arrow" aria-label={t('catalog.continueNext')} aria-controls={trackId} onClick={() => move(1)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      </div>}
    </div>
    {items.length ? <div ref={track} id={trackId} className="catalog-continue-grid">
      {items.map(item => {
        const progress = item.duration > 0 ? Math.min(100, Math.max(0, item.positionSeconds / item.duration * 100)) : 0
        const artwork = posterUrl(item.thumbnail || item.poster)
        const episode = t('catalog.playerEpisodeCode').replace('{season}', String(item.seasonNumber)).replace('{episode}', String(item.episodeNumber))
        return <button type="button" className="catalog-continue-card" key={item.videoPublicId} onClick={() => onChoose(item)}
          aria-label={t('catalog.resume') + ': ' + item.title + ' · ' + t('catalog.season') + ' ' + item.seasonNumber + ', ' + t('catalog.episode') + ' ' + item.episodeNumber}>
          {artwork && <img src={artwork} alt="" loading="lazy" onError={event => { event.currentTarget.style.visibility = 'hidden' }} />}
          <span className="catalog-continue-copy">
            <strong>{item.title}</strong>
            <span className="mb-2 flex justify-between gap-2 text-[10px] text-slate-200">
              <span>{episode}</span>
              <span>{Math.floor(item.positionSeconds / 60)} / {Math.ceil(item.duration / 60)} {t('catalog.minutes')}</span>
            </span>
            <span role="progressbar" aria-label={item.title ?? t('catalog.continue')} aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} className="catalog-progress">
              <span style={{ width: progress + '%' }} />
            </span>
          </span>
        </button>
      })}
    </div> : <p className="catalog-empty">{t('catalog.continueEmpty')}</p>}
  </section>
}
