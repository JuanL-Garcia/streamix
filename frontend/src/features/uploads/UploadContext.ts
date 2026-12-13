/** Comparte la cola de subidas entre las pantallas sin reiniciarla al navegar. */
import { createContext, useContext } from 'react'
import type { UploadQueue } from './UploadQueue'
export const UploadContext = createContext<UploadQueue | null>(null)
export function useUploads() {
  const queue = useContext(UploadContext)
  if (!queue) throw new Error('Missing upload queue')
  return queue
}
