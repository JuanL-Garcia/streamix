/** Exige una sesión con permisos administrativos antes de mostrar las rutas protegidas. */
import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import { isAdministrator } from '../session/roleAccess'

export default function RequireAdmin() {
  const { state } = useAuth()
  if (state.status !== 'authenticated') return null
  return isAdministrator(state.user) ? <Outlet /> : <Navigate to="/" replace />
}
