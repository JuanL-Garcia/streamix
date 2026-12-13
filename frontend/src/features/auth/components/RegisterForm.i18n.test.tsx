import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import I18nProvider from '../../../i18n/I18nProvider'
import LanguageSelector from '../../../shared/components/LanguageSelector'
import RegisterForm from './RegisterForm'
import { MemoryRouter } from 'react-router'

describe('RegisterForm: idioma', () => {
  it('traduce un error visible y conserva los datos', async () => {
    const user = userEvent.setup()

    render(
      <I18nProvider initialLocale="es">
        <MemoryRouter>
          <LanguageSelector />
          <RegisterForm />
        </MemoryRouter>
      </I18nProvider>,
    )

    await user.type(
      screen.getByLabelText('Nombre de usuario'),
      'demo',
    )
    await user.type(
      screen.getByLabelText('Correo electrónico'),
      'demo@example.test',
    )
    await user.type(
      screen.getByLabelText('Contraseña', { exact: true }),
      'ClaveDemo123!',
    )
    await user.type(
      screen.getByLabelText('Confirmar contraseña'),
      'OtraClave123!',
    )

    await user.click(
      screen.getByRole('button', { name: 'Crear cuenta' }),
    )

    expect(
      screen.getByText('Las contraseñas no coinciden.'),
    ).toBeInTheDocument()

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Idioma' }),
      'en',
    )

    expect(
      screen.getByText('The passwords do not match.'),
    ).toBeInTheDocument()

    expect(screen.getByLabelText('Username')).toHaveValue('demo')
    expect(screen.getByLabelText('Email address')).toHaveValue(
      'demo@example.test',
    )
    expect(
      screen.getByLabelText('Password', { exact: true }),
    ).toHaveValue('ClaveDemo123!')
  })
})