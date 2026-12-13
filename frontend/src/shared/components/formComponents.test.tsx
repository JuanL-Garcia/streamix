import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import FormField from './FormField'
import PasswordField from './PasswordField'
import Button from './Button'

describe('FormField', () => {
  it('asocia etiqueta, ayuda y error al campo', () => {
    render(
      <FormField
        name="email"
        label="Correo electrónico"
        hint="Usa tu correo habitual."
        error="El correo no es válido."
      />,
    )

    const input = screen.getByRole('textbox', {
      name: 'Correo electrónico',
    })

    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(
      'Usa tu correo habitual. El correo no es válido.',
    )
    expect(input).toHaveAttribute('name', 'email')
  })

  it('mantiene accesible una etiqueta visualmente oculta', () => {
    render(
      <FormField
        label="Nombre de usuario"
        name="username"
        hideLabel
      />,
    )

    expect(
      screen.getByRole('textbox', { name: 'Nombre de usuario' }),
    ).toBeInTheDocument()
  })
})

describe('PasswordField', () => {
  it('cambia visibilidad sin perder valor ni enviar el formulario', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <PasswordField
          name="password"
          label="Contraseña"
          showLabel="Mostrar contraseña"
          hideLabelText="Ocultar contraseña"
        />
      </form>,
    )

    const input = screen.getByLabelText('Contraseña')

    await user.type(input, 'ClaveDemo123!')

    expect(input).toHaveAttribute('type', 'password')

    await user.click(
      screen.getByRole('button', { name: 'Mostrar contraseña' }),
    )

    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveValue('ClaveDemo123!')
    expect(input).toHaveAttribute('name', 'password')
    expect(onSubmit).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', { name: 'Ocultar contraseña' }),
    )

    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveValue('ClaveDemo123!')
  })

  it('deshabilita el campo y el control de visibilidad', () => {
    render(
      <PasswordField
        name="password"
        label="Contraseña"
        showLabel="Mostrar contraseña"
        hideLabelText="Ocultar contraseña"
        disabled
      />,
    )

    expect(screen.getByLabelText('Contraseña')).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Mostrar contraseña' }),
    ).toBeDisabled()
  })
})

describe('Button', () => {
  it('no envía formularios por defecto', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <Button>Continuar</Button>
      </form>,
    )

    await user.click(
      screen.getByRole('button', { name: 'Continuar' }),
    )

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('envía el formulario cuando type es submit', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <Button type="submit">Guardar</Button>
      </form>,
    )

    await user.click(
      screen.getByRole('button', { name: 'Guardar' }),
    )

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('impide acciones mientras está cargando', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(
      <Button
        loading
        loadingLabel="Guardando…"
        onClick={onClick}
      >
        Guardar
      </Button>,
    )

    const button = screen.getByRole('button', {
      name: 'Guardando…',
    })

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')

    await user.click(button)

    expect(onClick).not.toHaveBeenCalled()
  })
})