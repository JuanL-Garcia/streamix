/** Distribuye encabezado, contenido y footer con accesos compartidos para la navegación. */
import AppFooter from '../components/AppFooter'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

type AppLayoutProps = {
  children: ReactNode
  homeLabel: string
  skipLabel: string
  navigationLabel?: string
  navigation?: ReactNode
  actions?: ReactNode
}

export default function AppLayout({
  children,
  homeLabel,
  skipLabel,
  navigationLabel,
  navigation,
  actions,
}: AppLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-streamix-background text-streamix-text">
      <a
        href="#app-content"
        className="sr-only z-50 rounded-lg bg-streamix-primary p-3 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {skipLabel}
      </a>

      <header className="border-b border-streamix-border bg-streamix-panel">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-5 px-4 py-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            aria-label={homeLabel}
            className="shrink-0 rounded text-2xl font-extrabold tracking-wide focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-streamix-accent"
          >
            STREAM<span className="text-streamix-accent">IX</span>
          </Link>

          {navigation && (
            <nav
              aria-label={navigationLabel}
              className="order-3 flex w-full flex-wrap items-center gap-4 sm:order-none sm:w-auto sm:flex-1"
            >
              {navigation}
            </nav>
          )}

          {actions && <div className="ml-auto flex items-center gap-3">{actions}</div>}
        </div>
      </header>

      <main
        id="app-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
      >
        {children}
      </main>
      <AppFooter />
    </div>
  )
}
