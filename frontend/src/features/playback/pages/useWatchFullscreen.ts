import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

type WebKitDocument = Document & {
  webkitFullscreenEnabled?: boolean
  webkitFullscreenElement?: Element | null
  webkitCurrentFullScreenElement?: Element | null
  webkitExitFullscreen?: () => void
  webkitCancelFullScreen?: () => void
}

type WebKitSurface = HTMLElement & {
  webkitRequestFullscreen?: () => void
  webkitRequestFullScreen?: () => void
}
type WebKitVideo = HTMLVideoElement & {
  webkitSupportsFullscreen?: boolean
  webkitDisplayingFullscreen?: boolean
  webkitEnterFullscreen?: () => void
  webkitExitFullscreen?: () => void
}

type FullscreenControl = {
  active: boolean
  enter: () => void | Promise<void>
  exit: () => void | Promise<void>
}

function getFullscreenControl(surface: WebKitSurface): FullscreenControl | null {
  const doc: WebKitDocument = surface.ownerDocument
  const video = surface.querySelector<WebKitVideo>('video')
  const controls: FullscreenControl[] = []

  if ((doc.fullscreenEnabled || doc.fullscreenElement === surface) &&
      typeof surface.requestFullscreen === 'function' && typeof doc.exitFullscreen === 'function') {
    controls.push({
      active: doc.fullscreenElement === surface,
      enter: surface.requestFullscreen.bind(surface),
      exit: doc.exitFullscreen.bind(doc),
    })
  }
  const webKitEnter = surface.webkitRequestFullscreen ?? surface.webkitRequestFullScreen
  const webKitExit = doc.webkitExitFullscreen ?? doc.webkitCancelFullScreen
  const webKitElement = doc.webkitFullscreenElement ?? doc.webkitCurrentFullScreenElement
  if (doc.webkitFullscreenEnabled !== false &&
      typeof webKitEnter === 'function' && typeof webKitExit === 'function') {
    controls.push({
      active: webKitElement === surface,
      enter: webKitEnter.bind(surface),
      exit: webKitExit.bind(doc),
    })
  }
  if (video && (video.webkitSupportsFullscreen !== false || video.webkitDisplayingFullscreen) &&
      typeof video.webkitEnterFullscreen === 'function' && typeof video.webkitExitFullscreen === 'function') {
    controls.push({
      active: video.webkitDisplayingFullscreen === true,
      enter: video.webkitEnterFullscreen.bind(video),
      exit: video.webkitExitFullscreen.bind(video),
    })
  }

  return controls.find(control => control.active) ?? controls[0] ?? null
}

export function useWatchFullscreen(surfaceRef: RefObject<HTMLElement | null>) {
  const [fullscreen, setFullscreen] = useState(false)
  const [fullscreenSupported, setFullscreenSupported] = useState(false)
  const [fullscreenError, setFullscreenError] = useState(false)

  useEffect(() => {
    const surface = surfaceRef.current
    if (!surface) return
    const doc = surface.ownerDocument
    const sync = () => {
      const control = getFullscreenControl(surface)
      setFullscreen(control?.active ?? false)
      setFullscreenSupported(control !== null)
    }
    const frame = requestAnimationFrame(sync)
    const documentEvents = ['fullscreenchange', 'webkitfullscreenchange']
    // Capture video events on the surface so replacing the episode keeps the listeners working.
    const videoEvents = ['loadedmetadata', 'canplay', 'emptied', 'webkitbeginfullscreen', 'webkitendfullscreen']
    documentEvents.forEach(event => doc.addEventListener(event, sync))
    videoEvents.forEach(event => surface.addEventListener(event, sync, true))
    return () => {
      cancelAnimationFrame(frame)
      documentEvents.forEach(event => doc.removeEventListener(event, sync))
      videoEvents.forEach(event => surface.removeEventListener(event, sync, true))
    }
  }, [surfaceRef])

  async function changeFullscreen(exitOnly = false) {
    const surface = surfaceRef.current
    const control = surface && getFullscreenControl(surface)
    if (!control || (exitOnly && !control.active)) return

    try {
      setFullscreenError(false)
      // Call synchronously from the click handler to retain the user gesture on iPad.
      await (control.active ? control.exit() : control.enter())
    } catch {
      setFullscreenError(true)
    }
  }

  return {
    fullscreen,
    fullscreenSupported,
    fullscreenError,
    toggleFullscreen: () => { void changeFullscreen() },
    exitFullscreen: () => { void changeFullscreen(true) },
  }
}
