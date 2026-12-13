/** Expone el servicio compartido de sincronización del progreso a los consumidores de React. */
import { createContext, useContext } from 'react'
import type { PlaybackLive } from './PlaybackLive'
export const PlaybackSyncContext = createContext<PlaybackLive | null>(null)
export const usePlaybackSync = () => useContext(PlaybackSyncContext)
