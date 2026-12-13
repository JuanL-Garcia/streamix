/** Restringe las pantallas de acceso a visitantes y redirige las sesiones ya autenticadas. */
import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import { getHomePath } from '../session/roleAccess'
import SessionCheckScreen from './SessionCheckScreen'

export default function GuestOnly() {
  const { state } = useAuth()

  if (state.status === 'checking') {
    return <SessionCheckScreen />
  }

  if (state.status === 'authenticated') {
    return <Navigate to={getHomePath(state.user)} replace />
  }

  return <Outlet />
}
