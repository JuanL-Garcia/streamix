/** Carga la vista previa del video administrativo y libera la reproducción al cambiar de contenido. */
import { useEffect, useRef, useState } from 'react'
import type Hls from 'hls.js'
import type { RefObject } from 'react'
import { useAuth } from '../../auth/hooks/useAuth'
import { useI18n } from '../../../i18n/useI18n'
import Button from '../../../shared/components/Button'

export default function AdminVideoPreview({
  publicId,
  videoRef,
  onReady,
  poster,
  onTimeUpdate,
  subtitleId = null,
}: {
  publicId: string
  videoRef: RefObject<HTMLVideoElement | null>
  onReady: () => void
  poster?: string
  onTimeUpdate?: () => void
  subtitleId?: number | null
}) {
  const { privateRequest, state } = useAuth()
  const { t } = useI18n()
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState(false)
  const hlsRef = useRef<Hls | null>(null)
  const selectedSubtitle = useRef(subtitleId)
  const pathRef = useRef('')
  const [subtitleError, setSubtitleError] = useState(false)
  const token = state.session?.token
  useEffect(() => {
    selectedSubtitle.current = subtitleId
    const hls = hlsRef.current
    if (!hls) return
    if (subtitleId === null) {
      hls.subtitleTrack = -1
      return
    }
    const found = hls.subtitleTracks.find((track) =>
      track.url.includes('/subtitles/' + subtitleId + '/'),
    )
    if (found) {
      hls.subtitleTrack = found.id
      hls.subtitleDisplay = true
    } else if (pathRef.current) hls.loadSource(pathRef.current)
  }, [subtitleId])
  useEffect(() => {
    const controller = new AbortController()
    let disposed = false
    let player: { destroy: () => void } | null = null
    const video = videoRef.current
    async function load() {
      try {
        const response = await privateRequest<{ data: { masterUrl: string } }>(
          '/api/media/videos/' + publicId,
          { signal: controller.signal },
        )
        const path = response.data?.data.masterUrl
        if (!path || !video || !token) throw new Error('Unavailable')
        const Hls = (await import('hls.js')).default
        if (disposed) return
        if (!Hls.isSupported()) throw new Error('Unsupported browser')
        const hls = new Hls({
          maxBufferLength: 20,
          backBufferLength: 15,
          xhrSetup(xhr, url) {
            const destination = new URL(url, window.location.origin)
            if (
              destination.origin !== window.location.origin ||
              !destination.pathname.startsWith('/api/media/')
            ) {
              throw new Error('Unexpected media destination')
            }
            xhr.setRequestHeader('Authorization', 'Bearer ' + token)
          },
        })
        player = hls
        hlsRef.current = hls
        pathRef.current = path
        const selectSubtitle = () => {
          if (disposed) return
          const id = selectedSubtitle.current
          if (id === null) return
          const found = hls.subtitleTracks.find((track) =>
            track.url.includes('/subtitles/' + id + '/'),
          )
          if (found) {
            hls.subtitleTrack = found.id
            hls.subtitleDisplay = true
            setSubtitleError(false)
          } else setSubtitleError(true)
        }
        hls.on(Hls.Events.MANIFEST_PARSED, () => queueMicrotask(selectSubtitle))
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => queueMicrotask(selectSubtitle))
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal && !disposed) setError(true)
        })
        hls.loadSource(path)
        hls.attachMedia(video)
        setError(false)
      } catch {
        if (!disposed) setError(true)
      }
    }
    void load()
    return () => {
      disposed = true
      controller.abort()
      player?.destroy()
      hlsRef.current = null
      video?.pause()
      video?.removeAttribute('src')
      video?.load()
    }
  }, [publicId, privateRequest, token, attempt, videoRef])
  return (
    <div className="space-y-2">
      <video
        ref={videoRef}
        poster={poster}
        onTimeUpdate={onTimeUpdate}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={onReady}
        aria-label={t('admin.videoPreview')}
        className="aspect-video w-full rounded-xl bg-black"
      />
      {subtitleError && (
        <p role="status" className="text-xs text-streamix-muted">
          {t('admin.subtitlePreviewUnavailable')}
        </p>
      )}
      {error && (
        <div className="space-y-2 text-sm text-streamix-muted">
          <p>{t('admin.previewUnavailable')}</p>
          <Button size="sm" variant="secondary" onClick={() => setAttempt((value) => value + 1)}>
            {t('admin.retry')}
          </Button>
        </div>
      )}
    </div>
  )
}
