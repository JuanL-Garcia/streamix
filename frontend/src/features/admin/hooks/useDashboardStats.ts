/** Carga las estadísticas y descarta los resultados de solicitudes canceladas o sustituidas. */
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/hooks/useAuth'
import { loadDashboard } from '../api/dashboardApi'
import type { DashboardStats } from '../api/dashboardApi'

export function useDashboardStats() {
  const { state, privateRequest } = useAuth()
  const userId = state.status === 'authenticated' ? state.user.id : null
  const [attempt, setAttempt] = useState(0)
  const key = String(userId) + '|' + attempt
  const [result, setResult] = useState<{
    userId: number
    key: string
    data: DashboardStats | null
    error: boolean
  } | null>(null)
  useEffect(() => {
    if (userId === null) return
    const controller = new AbortController()
    void loadDashboard(privateRequest, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ userId, key, data, error: false })
      },
      () => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            userId,
            key,
            data: previous?.userId === userId ? previous.data : null,
            error: true,
          }))
      },
    )
    return () => controller.abort()
  }, [userId, key, privateRequest])
  useEffect(() => {
    function visible() {
      if (document.visibilityState === 'visible') setAttempt((value) => value + 1)
    }
    document.addEventListener('visibilitychange', visible)
    return () => document.removeEventListener('visibilitychange', visible)
  }, [])
  const current = result?.userId === userId ? result : null
  return {
    data: current?.data ?? null,
    loading: userId !== null && current?.key !== key,
    error: current?.key === key && current.error,
    refresh: () => setAttempt((value) => value + 1),
  }
}
