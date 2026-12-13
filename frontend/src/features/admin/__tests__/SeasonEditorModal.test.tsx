import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import SeasonEditorModal from '../components/SeasonEditorModal'
import { ApiError } from '../../../shared/api/ApiError'
import type { SeasonItem } from '../api/seriesWorkspaceApi'
import { adminMessages } from '../../../i18n/messages/admin'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ privateRequest: request }) }))
const a = adminMessages.es
const existing: SeasonItem = { id: 91, seriesId: 73, seasonNumber: 2,
  name: 'Nombre español', description: 'Descripción española', poster: '/poster.png',
  isPublished: false, resolvedLocale: 'es' }
let translations: Record<string, { name: string; description: string }>
let row: SeasonItem
const persist = vi.fn()
const saved = vi.fn()
const close = vi.fn()
beforeEach(() => {
  request.mockReset(); persist.mockReset(); saved.mockReset(); close.mockReset()
  translations = { es: { name: existing.name!, description: existing.description! },
    ja: { name: '日本語', description: '日本語の説明' } }
  row = { ...existing }
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.open = true } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.open = false } })
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:season')
    static revokeObjectURL = vi.fn()
  })
  request.mockImplementation(async (path: string, options: { method?: string; body?: unknown }) => {
    const url = new URL(path, 'http://localhost')
    if (url.pathname.endsWith('/poster')) {
      row.poster = '/uploaded.png'
      return { status: 200, data: { data: { id: row.id, poster: row.poster } } }
    }
    if (options.method === 'POST' || options.method === 'PATCH') {
      const body = options.body as { seasonNumber: number; isPublished: boolean; poster?: null;
        translations: { locale: string; name: string; description: string }[] }
      for (const entry of body.translations) translations[entry.locale] = { name: entry.name, description: entry.description }
      row = { ...row, seasonNumber: body.seasonNumber, isPublished: body.isPublished,
        ...(body.poster === null ? { poster: null } : {}) }
    }
    const language = url.searchParams.get('locale') ?? 'es'
    const resolved = translations[language] ? language : 'es'
    return { status: 200, data: { data: { ...row, ...translations[resolved], resolvedLocale: resolved } } }
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
function mount(season: SeasonItem | null = null, other: SeasonItem[] = []) {
  return render(<I18nProvider initialLocale="es"><SeasonEditorModal seriesId={73} seriesTitle="Serie de prueba"
    season={season} nextNumber={3} locale="es" registeredSeasons={other}
    onPersist={persist} onSaved={saved} onClose={close} /></I18nProvider>)
}
function name() { return screen.getByRole('textbox', { name: a.seasonName }) }
function description() { return screen.getByRole('textbox', { name: a.seriesDescriptionLabel }) }
function save(edit = false) { return screen.getByRole('button', { name: edit ? a.saveSeason : a.seasonCreate }) }
async function loaded() { await waitFor(() => expect(name()).toBeEnabled()) }
function mutations() { return request.mock.calls.filter(([, options]) => options.method === 'POST' || options.method === 'PATCH') }

describe('Temporadas: contratos y borradores', () => {
  it('crea con ambos idiomas, conserva borradores entre pestañas y publica', async () => {
    const user = userEvent.setup(); mount()
    await user.type(name(), 'Nueva temporada')
    await user.type(description(), 'Primer párrafo\n\nSegundo párrafo')
    await user.click(screen.getByRole('tab', { name: /English/ }))
    expect(name()).toHaveValue('')
    await user.type(name(), 'New season')
    await user.click(screen.getByRole('tab', { name: /Español/ }))
    expect(description()).toHaveValue('Primer párrafo\n\nSegundo párrafo')
    await user.click(screen.getByRole('switch', { name: a.seasonPublication }))
    await user.click(save())
    await waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(mutations()[0][1]).toMatchObject({ method: 'POST', body: {
      seasonNumber: 3, isPublished: true, translations: [
        { locale: 'es', name: 'Nueva temporada', description: 'Primer párrafo\n\nSegundo párrafo' },
        { locale: 'en', name: 'New season', description: '' },
      ],
    } })
  })
  it('carga la traducción exacta, no copia el fallback y preserva idiomas no configurados', async () => {
    const user = userEvent.setup(); mount(existing); await loaded()
    expect(name()).toHaveValue('Nombre español')
    await user.click(screen.getByRole('tab', { name: /English/ }))
    expect(name()).toHaveValue('')
    await user.type(name(), 'English season')
    await user.click(save(true))
    await waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(mutations()[0][1].body.translations).toEqual([{ locale: 'en', name: 'English season', description: '' }])
    expect(translations.es.name).toBe('Nombre español')
    expect(translations.ja.name).toBe('日本語')
  })
  it('carga y conserva una traducción inglesa existente al editar español', async () => {
    translations.en = { name: 'Original English', description: 'Original English description' }
    const user = userEvent.setup(); mount(existing); await loaded()
    await user.clear(name()); await user.type(name(), 'Editado')
    await user.click(screen.getByRole('tab', { name: /English/ }))
    expect(name()).toHaveValue('Original English')
    await user.click(save(true)); await waitFor(() => expect(saved).toHaveBeenCalled())
    expect(translations.en.description).toBe('Original English description')
    expect(mutations()[0][1].body.translations).toHaveLength(1)
  })
  it('permite cambiar el número con botones y respeta límites', async () => {
    const user = userEvent.setup(); mount()
    const number = screen.getByRole('spinbutton', { name: a.seasonNumber })
    await user.click(screen.getByRole('button', { name: a.seasonIncrease }))
    expect(number).toHaveValue(4)
    await user.click(screen.getByRole('button', { name: a.seasonDecrease }))
    expect(number).toHaveValue(3)
    fireEvent.change(number, { target: { value: '1' } })
    expect(screen.getByRole('button', { name: a.seasonDecrease })).toBeDisabled()
    fireEvent.change(number, { target: { value: '999' } })
    expect(screen.getByRole('button', { name: a.seasonIncrease })).toBeDisabled()
  })
  it('impide números duplicados usando las temporadas ya cargadas', async () => {
    const user = userEvent.setup(); mount(null, [{ ...existing, seasonNumber: 3 }])
    await user.type(name(), 'Nueva'); await user.click(save())
    expect(screen.getAllByText(a.seasonDuplicate).length).toBeGreaterThan(0)
    expect(request).not.toHaveBeenCalled()
  })
  it('rechaza idiomas con descripción sin nombre y muestra estado incompleto', async () => {
    const user = userEvent.setup(); mount()
    await user.type(description(), 'Solo descripción')
    expect(screen.getByRole('tab', { name: /Español/ })).toHaveAccessibleName(/Incompleto/)
    await user.click(save())
    expect(screen.getByRole('alert')).toHaveTextContent(a.seasonInvalid)
    expect(request).not.toHaveBeenCalled()
  })
  it('no interpreta vaciar un idioma existente como eliminar su traducción', async () => {
    const user = userEvent.setup(); mount(existing); await loaded()
    await user.clear(name()); await user.clear(description()); await user.click(save(true))
    expect(screen.getByRole('alert')).toHaveTextContent(a.seasonInvalid)
    expect(mutations()).toHaveLength(0)
  })
  it('mantiene cambios al cancelar el descarte y permite descartarlos explícitamente', async () => {
    const user = userEvent.setup(); mount()
    await user.type(name(), 'Borrador')
    await user.click(screen.getByRole('button', { name: a.seriesCancel }))
    expect(close).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: a.keepEditing }))
    expect(name()).toHaveValue('Borrador')
    await user.click(screen.getByRole('button', { name: a.closeModal }))
    await user.click(screen.getByRole('button', { name: a.discardChanges }))
    expect(close).toHaveBeenCalledOnce()
  })
  it('cierra sin confirmación cuando no hay cambios', async () => {
    const user = userEvent.setup(); mount()
    await user.click(screen.getByRole('button', { name: a.seriesCancel }))
    expect(close).toHaveBeenCalledOnce()
  })
  it('no permite guardar cuando falla cargar algún idioma', async () => {
    request.mockRejectedValue(new Error('offline'))
    mount(existing)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(a.seasonLoadTranslationsFailed))
    expect(name()).toBeDisabled(); expect(save(true)).toBeDisabled()
  })
  it('conserva datos tras un conflicto de guardado', async () => {
    request.mockRejectedValue(new ApiError({ kind: 'http', status: 409, code: 'CONFLICT', message: 'Conflict' }))
    const user = userEvent.setup(); mount()
    await user.type(name(), 'Sin perder'); await user.click(save())
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(a.contentConflict))
    expect(name()).toHaveValue('Sin perder')
    expect(close).not.toHaveBeenCalled()
  })
  it('elimina la portada solo mediante PATCH al guardar', async () => {
    const user = userEvent.setup(); mount(existing); await loaded()
    expect(screen.getByRole('img', { name: a.posterSelectedPreview })).toHaveAttribute('src', '/poster.png')
    await user.click(screen.getByRole('button', { name: a.seasonPosterRemove }))
    expect(mutations()).toHaveLength(0)
    await user.click(save(true)); await waitFor(() => expect(saved).toHaveBeenCalled())
    expect(mutations()[0][1]).toMatchObject({ method: 'PATCH', body: { poster: null, translations: [] } })
  })
  it('conserva el ID después de fallo parcial y reintenta portada sin crear otra temporada', async () => {
    const implementation = request.getMockImplementation()!
    let uploads = 0
    request.mockImplementation(async (...args) => {
      if (args[0].endsWith('/poster') && ++uploads === 1) throw new Error('offline')
      return implementation(...args)
    })
    const user = userEvent.setup(); mount()
    await user.type(name(), 'Con portada')
    const file = new File(['image'], 'cover.png', { type: 'image/png' })
    fireEvent.drop(screen.getByRole('button', { name: a.posterDropAction }), { dataTransfer: { files: [file], types: ['Files'] } })
    expect(screen.getByRole('img', { name: a.posterSelectedPreview })).toHaveAttribute('src', 'blob:season')
    await user.click(save())
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(a.seasonPosterFailed))
    expect(persist).toHaveBeenCalled(); expect(close).not.toHaveBeenCalled()
    await user.click(save()); await waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(mutations().filter(([, options]) => options.method === 'POST' && !(options.body instanceof FormData))).toHaveLength(1)
    expect(mutations().some(([path, options]) => path.startsWith('/api/seasons/91?') && options.method === 'PATCH')).toBe(true)
    expect(persist).toHaveBeenLastCalledWith(expect.objectContaining({ poster: '/uploaded.png' }))
  })
})
