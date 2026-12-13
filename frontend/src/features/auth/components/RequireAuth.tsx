/** Espera la comprobación de sesión y redirige a acceso cuando no hay autenticación válida. */
import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import SessionCheckScreen from './SessionCheckScreen'

export default function RequireAuth() {
  const { state } = useAuth()

  if (state.status === 'checking') {
    return <SessionCheckScreen />
  }

  if (state.status === 'anonymous') {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}
