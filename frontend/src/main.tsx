/** Monta la aplicación React y carga los estilos compartidos una sola vez. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
import AppProviders from './app/AppProviders'
import './index.css'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('No se encontró el elemento raíz de la aplicación.')
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>,
)
