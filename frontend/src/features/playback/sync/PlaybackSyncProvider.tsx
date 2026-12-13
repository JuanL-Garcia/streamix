/** Vincula la sincronización del progreso al ciclo de vida de la sesión autenticada. */
import { useEffect, useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../../auth/hooks/useAuth'
import { PlaybackLive } from './PlaybackLive'
import { PlaybackSyncContext } from './PlaybackSyncContext'

export default function PlaybackSyncProvider({ children }: { children: ReactNode }) {
  const { state, privateRequest } = useAuth()
  const [live] = useState(() => new PlaybackLive(privateRequest))
  useLayoutEffect(() => {
    live.setRequest(privateRequest)
  }, [live, privateRequest])
  const userId = state.status === 'authenticated' ? state.user.id : null
  useEffect(() => {
    if (userId !== null) live.start(userId)
    return () => live.stop()
  }, [live, userId])
  return <PlaybackSyncContext value={live}>{children}</PlaybackSyncContext>
}
