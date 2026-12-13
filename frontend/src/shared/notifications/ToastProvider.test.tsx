import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../i18n/I18nProvider'
import ToastProvider from './ToastProvider'
import { useToast } from './ToastContext'

function Trigger() {
  const notify = useToast()
  return <button onClick={() => notify({ key: 'admin.seriesSaved' })}>Guardar</button>
}
function mount() {
  render(<I18nProvider initialLocale="es"><ToastProvider><Trigger /></ToastProvider></I18nProvider>)
}
afterEach(() => vi.useRealTimers())
describe('Notificaciones temporales', () => {
  it('muestra confirmación fuera del formulario y desaparece a los tres segundos', () => {
    vi.useFakeTimers()
    mount()
    fireEvent.click(screen.getByText('Guardar'))
    expect(screen.getByRole('status')).toHaveTextContent('La información de la serie')
    act(() => vi.advanceTimersByTime(2999))
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
  it('permite cerrar manualmente y limita la acumulación a tres avisos', () => {
    mount()
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('Guardar'))
    expect(screen.getAllByRole('status')).toHaveLength(3)
    fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar notificación' })[0])
    expect(screen.getAllByRole('status')).toHaveLength(2)
  })
  it('conserva el aviso mientras el usuario lo consulta con el mouse', () => {
    vi.useFakeTimers()
    mount()
    fireEvent.click(screen.getByText('Guardar'))
    const item = screen.getByRole('status').closest('li')!
    fireEvent.mouseEnter(item)
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByRole('status')).toBeInTheDocument()
    fireEvent.mouseLeave(item)
    act(() => vi.advanceTimersByTime(3000))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
