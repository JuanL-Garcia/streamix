import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../i18n/I18nProvider'
import { AuthContext, type AuthContextValue } from '../auth/context/AuthContext'
import AccountPage from './AccountPage'
import { ApiError } from '../../shared/api/ApiError'

afterEach(cleanup)
const user = { id: 42, email: 'viewer@example.test', roles: ['ROLE_USER'], createdAt: null,
  preferences: { interfaceLocale: 'es', preferredAudioLocale: 'ja', preferredSubtitleLocale: 'en', subtitlesEnabled: true } }
function LocationProbe() { return <span data-testid='location'>{useLocation().pathname}</span> }
function setup() {
  const request = vi.fn().mockImplementation(async (path: string) => ({ status: 200, data: path === '/api/me/sessions' ? { sessions: [
    { id: 1, deviceName: 'Actual', isCurrent: true, lastActivity: null },
    { id: 2, deviceName: 'Televisor', isCurrent: false, lastActivity: null },
  ] } : path === '/api/me/preferences' ? user : { requiresLogin: false } }))
  const accept = vi.fn()
  const value: AuthContextValue = { state: { status: 'authenticated', user, session: { version: 1, token: 'test', expiresAt: Date.now() + 3600000 }, errorKey: null },
    privateRequest: request, acceptPlaybackPreferences: accept, logout: vi.fn(), login: vi.fn(), retrySession: vi.fn(),
    persistenceAvailable: true, isLoggingOut: false, isLoggingIn: false, pendingVerification: null, clearPendingVerification: vi.fn(),
    isSavingInterfaceLocale: false, interfaceLocaleErrorKey: null, saveInterfaceLocale: vi.fn() }
  render(<I18nProvider initialLocale="es"><MemoryRouter><AuthContext.Provider value={value}><AccountPage /><LocationProbe /></AuthContext.Provider></MemoryRouter></I18nProvider>)
  return { request, accept, logout: value.logout }
}
describe('Administrar cuenta', () => {
  it('muestra dispositivos y solo permite revocar otras sesiones', async () => {
    const { request } = setup()
    const device = await screen.findByText('Televisor')
    expect(within(screen.getByText('Actual').closest('li')!).queryByRole('button')).toBeNull()
    await userEvent.click(within(device.closest('li')!).getByRole('button'))
    await waitFor(() => expect(screen.queryByText('Televisor')).toBeNull())
    expect(request).toHaveBeenCalledWith('/api/me/sessions/2', expect.objectContaining({ method: 'DELETE' }))
  })
  it('guarda únicamente preferencias de reproducción y sincroniza el usuario', async () => {
    const { request, accept } = setup()
    await userEvent.selectOptions(screen.getByLabelText('Idioma de audio'), 'en')
    await userEvent.click(screen.getByLabelText('Subtítulos habilitados'))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }))
    await screen.findByText('Cambios guardados.')
    expect(request).toHaveBeenCalledWith('/api/me/preferences', expect.objectContaining({ method: 'PATCH', body: {
      preferredAudioLocale: 'en', preferredSubtitleLocale: 'en', subtitlesEnabled: false,
    } }))
    expect(accept).toHaveBeenCalledWith(user)
  })
  it('rechaza contraseñas que no coinciden sin modificar la cuenta', async () => {
    const { request } = setup()
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'Current-123')
    await userEvent.type(screen.getByLabelText('Nueva contraseña'), 'New-password-123')
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar acceso' }))
    await screen.findByText('Las contraseñas no coinciden.')
    expect(request.mock.calls.some(([path]) => path === '/api/me/credentials')).toBe(false)
  })
  it('muestra el error de contraseña actual sin cerrar la sesión', async () => {
    const { request } = setup()
    await screen.findByText('Televisor')
    request.mockRejectedValueOnce(new ApiError({ kind: 'http', status: 422, code: 'INVALID_CURRENT_PASSWORD', message: 'Invalid' }))
    await userEvent.type(screen.getByLabelText('Correo electrónico'), '.new')
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar acceso' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('alert')).toHaveTextContent('La contraseña actual no es correcta.')
  })
  it('actualiza contraseña, borra los campos y conserva el acceso actual', async () => {
    const { request, logout } = setup()
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'Current-123')
    await userEvent.type(screen.getByLabelText('Nueva contraseña'), 'Replacement-123')
    await userEvent.type(screen.getByLabelText('Confirmar nueva contraseña'), 'Replacement-123')
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar acceso' }))
    await screen.findByText('Cambios guardados.')
    expect(request).toHaveBeenCalledWith('/api/me/credentials', expect.objectContaining({ method: 'PATCH', body: {
      currentPassword: 'Current-123', newPassword: 'Replacement-123',
    } }))
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('')
    expect(screen.getByLabelText('Nueva contraseña')).toHaveValue('')
    expect(logout).not.toHaveBeenCalled()
  })
  it('termina sesión y dirige a verificación cuando cambia el correo', async () => {
    const { request, logout } = setup()
    await screen.findByText('Televisor')
    request.mockResolvedValueOnce({ status: 200, data: { requiresLogin: true } })
    await userEvent.clear(screen.getByLabelText('Correo electrónico'))
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'new@example.test')
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'Current-123')
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar acceso' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/verify-email/pending'))
    expect(logout).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledWith('/api/me/credentials', expect.objectContaining({ body: {
      currentPassword: 'Current-123', email: 'new@example.test',
    } }))
  })})
