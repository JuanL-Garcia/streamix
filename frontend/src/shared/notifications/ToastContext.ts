/** Define las notificaciones temporales que pueden solicitar los componentes. */
import { createContext, useContext } from 'react'
import type { TranslationKey } from '../../i18n/resources'

export type ToastMessage = {
  key: TranslationKey
  params?: Record<string, string>
}
export type Notify = (message: ToastMessage) => void
export const ToastContext = createContext<Notify | null>(null)
export function useToast(): Notify {
  const notify = useContext(ToastContext)
  if (!notify) throw new Error('ToastProvider is required.')
  return notify
}
