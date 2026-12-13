import { render, screen } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import TagMultiSelect from '../components/TagMultiSelect'

const options = [{ code: 'documentary', name: 'Documental' }, { code: 'culture', name: 'Cultura' }]
let savedLocale: string | null
beforeEach(() => { savedLocale = localStorage.getItem('streamix.interfaceLocale') })
afterEach(() => {
  if (savedLocale === null) localStorage.removeItem('streamix.interfaceLocale')
  else localStorage.setItem('streamix.interfaceLocale', savedLocale)
})

function contents(selected: string[] = [], locale: 'es' | 'en' = 'es', key = 'initial') {
  return <I18nProvider initialLocale={locale}>
    <LanguageSelector />
    <form aria-label="Filtros"><TagMultiSelect key={key} options={options} defaultValue={selected} /></form>
    <button>Fuera</button>
  </I18nProvider>
}

async function open() {
  const summary = document.querySelector('summary')!
  await userEvent.setup().click(summary)
  return summary
}

describe('TagMultiSelect', () => {
  it('sincroniza checks, resumen y etiquetas seleccionadas en modo controlado', async () => {
    function Controlled() {
      const [tags, setTags] = useState<string[]>([])
      return <I18nProvider initialLocale="es"><form>
        <TagMultiSelect options={options} defaultValue={[]} value={tags} onChange={setTags} showSelected />
      </form></I18nProvider>
    }
    render(<Controlled />)
    const user = userEvent.setup()
    const summary = await open()
    await user.click(screen.getByRole('checkbox', { name: 'Documental' }))
    expect(summary).toHaveTextContent('Documental')
    await user.click(screen.getByRole('checkbox', { name: 'Cultura' }))
    await user.type(screen.getByRole('searchbox'), 'sin resultados')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(new FormData(document.querySelector('form')!).getAll('tag')).toEqual(['culture', 'documentary'])
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Quitar etiqueta: Cultura' }))
    expect(summary).toHaveTextContent('Documental')
    expect(new FormData(document.querySelector('form')!).getAll('tag')).toEqual(['documentary'])
  })

  it('resume ninguna, una o varias selecciones y conserva FormData al cerrar', async () => {
    render(contents())
    const user = userEvent.setup()
    const summary = await open()
    expect(summary).toHaveTextContent('Todos')
    await user.click(screen.getByRole('checkbox', { name: 'Documental' }))
    expect(summary).toHaveTextContent('Documental')
    await user.click(screen.getByRole('checkbox', { name: 'Cultura' }))
    expect(summary).toHaveTextContent('2 seleccionadas')
    await user.click(summary)
    expect(summary.parentElement).not.toHaveAttribute('open')
    expect(new FormData(document.querySelector('form')!).getAll('tag')).toEqual(['culture', 'documentary'])
    await user.click(summary)
    await user.click(screen.getByRole('checkbox', { name: 'Documental' }))
    expect(summary).toHaveTextContent('Cultura')
    await user.click(screen.getByRole('checkbox', { name: 'Cultura' }))
    expect(summary).toHaveTextContent('Todos')
  })

  it('traduce el conteo visible sin perder selecciones', async () => {
    render(contents(['documentary', 'culture']))
    const user = userEvent.setup()
    expect(document.querySelector('summary')).toHaveTextContent('2 seleccionadas')
    await user.selectOptions(screen.getByRole('combobox'), 'en')
    expect(document.querySelector('summary')).toHaveTextContent('2 selected')
    expect(new FormData(document.querySelector('form')!).getAll('tag')).toHaveLength(2)
  })

  it('deduplica valores iniciales y usa el nombre con una selección', () => {
    render(contents(['culture', 'culture'], 'en'))
    expect(document.querySelector('summary')).toHaveTextContent('Cultura')
    expect(new FormData(document.querySelector('form')!).getAll('tag')).toEqual(['culture'])
  })

  it('cierra con Escape y devuelve el foco al disparador', async () => {
    render(contents())
    const user = userEvent.setup()
    const summary = await open()
    await user.tab()
    expect(screen.getByRole('searchbox', { name: 'Buscar etiquetas…' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(summary.parentElement).not.toHaveAttribute('open')
    expect(summary).toHaveFocus()
  })

  it('ordena, filtra sin acentos y conserva selecciones ocultas al enviar', async () => {
    render(<I18nProvider initialLocale="es"><form>
      <TagMultiSelect options={[...options, { code: 'action', name: 'Acción' }]}
        defaultValue={['documentary']} />
    </form></I18nProvider>)
    const user = userEvent.setup()
    await open()
    expect(screen.getAllByRole('checkbox').map(input => input.getAttribute('value')))
      .toEqual(['action', 'culture', 'documentary'])
    const search = screen.getByRole('searchbox', { name: 'Buscar etiquetas…' })
    await user.type(search, 'ACCION')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    await user.click(screen.getByRole('checkbox', { name: 'Acción' }))
    expect(new FormData(document.querySelector('form')!).getAll('tag'))
      .toEqual(['action', 'documentary'])
    expect(document.querySelector('summary')).toHaveTextContent('2 seleccionadas')
    await user.clear(search)
    await user.type(search, 'inexistente')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('No hay etiquetas que coincidan.')
    expect(new FormData(document.querySelector('form')!).getAll('tag'))
      .toEqual(['action', 'documentary'])
    await user.clear(search)
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  })
  it('cierra al pulsar fuera', async () => {
    render(contents())
    const summary = await open()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Fuera' }))
    expect(summary.parentElement).not.toHaveAttribute('open')
  })

  it('reinicia las selecciones al cambiar la clave de la consulta', () => {
    const view = render(contents(['culture']))
    view.rerender(contents([], 'es', 'cleared'))
    expect(document.querySelector('summary')).toHaveTextContent('Todos')
    expect(new FormData(document.querySelector('form')!).getAll('tag')).toEqual([])
  })

  it('conserva selección no aplicada mientras se recargan las opciones', async () => {
    const view = render(<I18nProvider initialLocale="es"><form>
      <TagMultiSelect options={options} defaultValue={[]} />
    </form></I18nProvider>)
    await open()
    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Cultura' }))
    view.rerender(<I18nProvider initialLocale="es"><form>
      <TagMultiSelect options={[]} defaultValue={[]} loading />
    </form></I18nProvider>)
    expect(new FormData(document.querySelector('form')!).getAll('tag')).toEqual(['culture'])
    view.rerender(<I18nProvider initialLocale="es"><form>
      <TagMultiSelect options={[{ code: 'culture', name: 'Culture' }]} defaultValue={[]} />
    </form></I18nProvider>)
    expect(document.querySelector('summary')).toHaveTextContent('Culture')
  })
})
