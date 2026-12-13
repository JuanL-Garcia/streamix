import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import PosterUploadField from '../components/PosterUploadField'

const createUrl = vi.fn()
const revokeUrl = vi.fn()
const NativeURL = URL
const changed = vi.fn()
const validity = vi.fn()

beforeEach(() => {
  let count = 0
  createUrl.mockReset().mockImplementation(() => 'blob:poster-' + ++count)
  revokeUrl.mockReset()
  changed.mockReset()
  validity.mockReset()
  vi.stubGlobal('URL', class extends NativeURL {
    static createObjectURL = createUrl
    static revokeObjectURL = revokeUrl
  })
})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function mount(disabled = false, currentUrl: string | null = null) {
  function Field() {
    const [file, setFile] = useState<File | null>(null)
    return <I18nProvider initialLocale="es"><PosterUploadField
      file={file} currentUrl={currentUrl} disabled={disabled}
      onChange={value => { changed(value); setFile(value) }} onValidityChange={validity}
    /></I18nProvider>
  }
  return render(<Field />)
}

function drop(files: File[]) {
  return fireEvent.drop(screen.getByRole('button', { name: 'Seleccionar o reemplazar el póster' }),
    { dataTransfer: { files, types: ['Files'] } })
}

describe('Póster: drag-and-drop', () => {
  it('acepta una imagen, muestra preview y revoca la URL al reemplazar/desmontar', () => {
    const view = mount()
    const first = new File(['png'], 'poster.png', { type: 'image/png' })
    drop([first])
    expect(changed).toHaveBeenLastCalledWith(first)
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:poster-1')
    const second = new File(['webp'], 'nuevo.webp', { type: 'image/webp' })
    drop([second])
    expect(changed).toHaveBeenLastCalledWith(second)
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:poster-2')
    expect(revokeUrl).toHaveBeenCalledWith('blob:poster-1')
    view.unmount()
    expect(revokeUrl).toHaveBeenCalledWith('blob:poster-2')
  })

  it.each([
    [new File(['svg'], 'fake.svg', { type: 'image/svg+xml' })],
    [new File([], 'empty.png', { type: 'image/png' })],
    [new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })],
    [new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.png', { type: 'image/png' })],
  ])('rechaza archivos inválidos sin reemplazar el póster actual (%#)', (...files) => {
    mount(false, 'https://example.test/current.jpg')
    drop(files)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(changed).not.toHaveBeenCalled()
    expect(validity).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.test/current.jpg')
  })

  it('recupera la validez después de un rechazo', () => {
    mount()
    drop([new File(['bad'], 'bad.txt', { type: 'text/plain' })])
    drop([new File(['image'], 'good.jpg', { type: 'image/jpeg' })])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(validity).toHaveBeenLastCalledWith(false)
  })

  it('bloquea drops durante el guardado y evita la navegación predeterminada', () => {
    mount(true)
    expect(screen.getByRole('button')).toBeDisabled()
    expect(drop([new File(['image'], 'good.png', { type: 'image/png' })])).toBe(false)
    expect(changed).not.toHaveBeenCalled()
  })

  it('conserva selección mediante el input y abre el selector con teclado', async () => {
    mount()
    const user = userEvent.setup()
    const input = screen.getByLabelText('Póster de la serie') as HTMLInputElement
    const click = vi.spyOn(input, 'click')
    screen.getByRole('button').focus()
    await user.keyboard('{Enter}')
    expect(click).toHaveBeenCalledOnce()
    await user.upload(input, new File(['image'], 'poster.png', { type: 'image/png' }))
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:poster-1')
  })

  it('resalta la zona al arrastrar archivos y restablece su aspecto al salir', () => {
    mount()
    const zone = screen.getByRole('button')
    fireEvent.dragOver(zone, { dataTransfer: { types: ['Files'], dropEffect: '' } })
    expect(zone).toHaveClass('bg-streamix-primary/15')
    fireEvent.dragLeave(zone, { relatedTarget: null })
    expect(zone).not.toHaveClass('bg-streamix-primary/15')
  })
})
