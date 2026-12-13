/** Compone los proveedores compartidos para que las pantallas utilicen la misma sesión e idioma. */
import type { ReactNode } from 'react'
import { BrowserRouter } from 'react-router'
import I18nProvider from '../i18n/I18nProvider'
import AuthProvider from '../features/auth/context/AuthProvider'

type AppProvidersProps = {
  children: ReactNode
}

export default function AppProviders({ children }: AppProvidersProps) {
  return (
    <I18nProvider>
      <BrowserRouter>
        <AuthProvider>{children}</AuthProvider>
      </BrowserRouter>
    </I18nProvider>
  )
}
