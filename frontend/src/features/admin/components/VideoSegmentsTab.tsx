/** Presenta los marcadores temporales junto con las herramientas de edición de segmentos. */
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import type { TranslationKey } from '../../../i18n/resources'
import type { EpisodeItem, EpisodeValues } from '../api/seriesWorkspaceApi'
import type { MarkerField } from './videoMarkers'
import { formatVideoTime } from './videoTime'
import Button from '../../../shared/components/Button'
import VideoEditIcon from './VideoEditIcon'
import VideoTimeInput from './VideoTimeInput'
import AdminVideoPreview from './AdminVideoPreview'

export default function VideoSegmentsTab({
  episode,
  values,
  drafts,
  videoRef,
  active,
  ready,
  onReady,
  onDraft,
  onTime,
  subtitleId,
}: {
  episode: EpisodeItem
  values: EpisodeValues
  drafts: Record<MarkerField, string>
  videoRef: RefObject<HTMLVideoElement | null>
  active: boolean
  ready: boolean
  onReady: () => void
  onDraft: (field: MarkerField, value: string) => void
  onTime: (field: MarkerField, value: number | null) => void
  subtitleId: number | null
}) {
  const { t } = useI18n()
  const boundary = useRef<number | null>(null)
  const [playError, setPlayError] = useState(false)
  useEffect(() => {
    if (!active) {
      videoRef.current?.pause()
      boundary.current = null
    }
  }, [active, videoRef])
  function fieldError(field: MarkerField): TranslationKey | null {
    const value = values[field]
    if (value != null && (!Number.isSafeInteger(value) || value < 0))
      return 'admin.invalidTimeFormat'
    const part = field.startsWith('intro') ? 'intro' : 'credits'
    const start = values[part === 'intro' ? 'introStart' : 'creditsStart']
    const end = values[part === 'intro' ? 'introEnd' : 'creditsEnd']
    if ((start == null) !== (end == null)) return 'admin.markerPairRequired'
    if (start != null && end != null && end <= start) return 'admin.markerEndAfterStart'
    if (end != null && values.duration > 0 && end > values.duration)
      return 'admin.markerWithinDuration'
    if (part === 'credits' && start != null && values.introEnd != null && start < values.introEnd)
      return 'admin.markerCreditsAfterIntro'
    return null
  }
  async function play(start: number, end: number) {
    const video = videoRef.current
    if (!video || !ready) return
    boundary.current = end
    video.currentTime = start
    try {
      await video.play()
      setPlayError(false)
    } catch {
      boundary.current = null
      setPlayError(true)
    }
  }
  const duration = Number.isFinite(values.duration) && values.duration > 0 ? values.duration : 0
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(20rem,1fr)]">
      <div className="min-w-0 space-y-3">
        {episode.playbackReady ? (
          <AdminVideoPreview
            publicId={episode.publicId}
            videoRef={videoRef}
            onReady={onReady}
            poster={episode.thumbnail ?? undefined}
            subtitleId={subtitleId}
            onTimeUpdate={() => {
              const video = videoRef.current
              if (video && boundary.current !== null && video.currentTime >= boundary.current) {
                const end = boundary.current
                boundary.current = null
                video.pause()
                video.currentTime = end
              }
            }}
          />
        ) : (
          <div className="flex aspect-video items-center justify-center rounded-xl border border-streamix-border bg-black p-5 text-center text-sm text-streamix-muted">
            {t('admin.previewUnavailable')}
          </div>
        )}
        {playError && (
          <p role="alert" className="text-xs text-rose-300">
            {t('admin.previewUnavailable')}
          </p>
        )}
        <div
          className="relative h-4 overflow-hidden rounded border border-streamix-border bg-streamix-primary"
          role="img"
          aria-label={t('admin.segmentTimeline')}
        >
          {(['intro', 'credits'] as const).map((part) => {
            const start = values[part === 'intro' ? 'introStart' : 'creditsStart']
            const end = values[part === 'intro' ? 'introEnd' : 'creditsEnd']
            if (
              !duration ||
              start == null ||
              end == null ||
              !Number.isFinite(start) ||
              !Number.isFinite(end) ||
              start < 0 ||
              end <= start ||
              end > duration
            )
              return null
            return (
              <span
                key={part}
                className={
                  'absolute inset-y-0 ' + (part === 'intro' ? 'bg-purple-500' : 'bg-orange-400')
                }
                style={{
                  left: (start / duration) * 100 + '%',
                  width: ((end - start) / duration) * 100 + '%',
                }}
              />
            )
          })}
        </div>
        <div className="flex justify-between text-[10px] tabular-nums text-streamix-muted">
          <span>00:00:00</span>
          <span>{formatVideoTime(values.introEnd)}</span>
          <span>{formatVideoTime(values.creditsStart)}</span>
          <span>{formatVideoTime(duration)}</span>
        </div>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-[11px] text-streamix-muted">
          {[
            ['segmentIntroduction', 'bg-purple-500'],
            ['segmentMain', 'bg-streamix-primary'],
            ['segmentCredits', 'bg-orange-400'],
          ].map(([key, color]) => (
            <li key={key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={'size-2.5 rounded-sm ' + color} />
              {t(('admin.' + key) as TranslationKey)}
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 space-y-3">
        {(['intro', 'credits'] as const).map((part) => {
          const startField: MarkerField = part === 'intro' ? 'introStart' : 'creditsStart'
          const endField: MarkerField = part === 'intro' ? 'introEnd' : 'creditsEnd'
          const start = values[startField]
          const end = values[endField]
          const label = t(part === 'intro' ? 'admin.segmentIntroduction' : 'admin.segmentCredits')
          return (
            <fieldset
              key={part}
              className="min-w-0 rounded-xl border border-streamix-border bg-streamix-background/50 p-3"
            >
              <legend
                className={
                  'flex items-center gap-2 px-1 text-sm font-semibold ' +
                  (part === 'intro' ? 'text-purple-400' : 'text-orange-300')
                }
              >
                <VideoEditIcon name="segments" />
                {label}
              </legend>
              <div className="grid min-w-0 grid-cols-2 gap-3">
                {[startField, endField].map((field, index) => (
                  <div key={field} className="min-w-0">
                    <VideoTimeInput
                      label={
                        label + ' · ' + t(index === 0 ? 'admin.segmentStart' : 'admin.segmentEnd')
                      }
                      value={drafts[field]}
                      error={fieldError(field)}
                      onChange={(value) => onDraft(field, value)}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!ready}
                      className="mt-1.5 w-full !px-1 !text-[11px]"
                      aria-label={
                        t('admin.captureTime') + ': ' + t(('admin.' + field) as TranslationKey)
                      }
                      onClick={() => {
                        if (videoRef.current && ready && videoRef.current.readyState >= 1)
                          onTime(field, Math.floor(videoRef.current.currentTime))
                      }}
                    >
                      {t('admin.captureTime')}
                    </Button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap justify-between gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="!text-xs"
                  disabled={
                    !ready ||
                    start == null ||
                    end == null ||
                    !!fieldError(startField) ||
                    !!fieldError(endField)
                  }
                  aria-label={t('admin.playSegment') + ': ' + label}
                  onClick={() => {
                    if (start != null && end != null) void play(start, end)
                  }}
                >
                  <span className="flex items-center gap-1">
                    <VideoEditIcon name="play" />
                    {t('admin.playSegment')}
                  </span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="!border-rose-400/50 !text-xs !text-rose-300"
                  aria-label={t('admin.clearSegment') + ': ' + label}
                  onClick={() => {
                    boundary.current = null
                    onTime(startField, null)
                    onTime(endField, null)
                  }}
                >
                  <span className="flex items-center gap-1">
                    <VideoEditIcon name="delete" />
                    {t('admin.clearSegment')}
                  </span>
                </Button>
              </div>
            </fieldset>
          )
        })}
      </div>
    </div>
  )
}
