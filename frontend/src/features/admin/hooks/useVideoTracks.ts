/** Coordina la carga y actualización de pistas para la fuente seleccionada. */
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/hooks/useAuth'
import { ApiError } from '../../../shared/api/ApiError'
import { listVideoTracks, loadVideoSource } from '../api/videoTracksApi'
import type { VideoTrack } from '../api/videoTracksApi'

export function useVideoTracks(publicId: string | undefined, enabled: boolean) {
  const { privateRequest } = useAuth()
  const [attempt, setAttempt] = useState(0)
  const key = publicId + '|' + attempt
  const [result, setResult] = useState<{
    key: string
    source: string | null
    rows: VideoTrack[]
    error: boolean
    unavailable: boolean
  } | null>(null)
  useEffect(() => {
    if (!enabled || !publicId) return
    const controller = new AbortController()
    let timer: number | undefined
    let source: string | null = null
    async function refresh() {
      if (controller.signal.aborted) return
      if (document.visibilityState === 'hidden') {
        timer = window.setTimeout(refresh, 5000)
        return
      }
      try {
        source ??= await loadVideoSource(privateRequest, publicId!, controller.signal)
        const rows = await listVideoTracks(privateRequest, source, controller.signal)
        if (controller.signal.aborted) return
        setResult({ key, source, rows, error: false, unavailable: false })
        if (rows.some((row) => ['pending', 'running', 'processing'].includes(row.processingStatus)))
          timer = window.setTimeout(refresh, 5000)
      } catch (error) {
        if (controller.signal.aborted) return
        setResult((previous) => ({
          key,
          source,
          rows: previous?.source === source ? previous.rows : [],
          error: !(error instanceof ApiError && error.status === 404 && source === null),
          unavailable: error instanceof ApiError && error.status === 404 && source === null,
        }))
      }
    }
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [enabled, publicId, key, privateRequest])
  return {
    source: result?.source ?? null,
    rows: result?.rows ?? [],
    loading: enabled && result?.key !== key,
    error: result?.key === key && result.error,
    unavailable: result?.key === key && result.unavailable,
    refresh: () => setAttempt((value) => value + 1),
  }
}
