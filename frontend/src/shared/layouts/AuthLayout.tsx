/** Proporciona el marco visual de acceso y registro con sus enlaces informativos. */
import AppFooter from '../components/AppFooter'
import type { ReactNode } from 'react'
import Brand from '../components/Brand'

type AuthLayoutProps = {
  children: ReactNode
  tagline: string
  titleId: string
  cardClassName?: string
}

export default function AuthLayout({
  children,
  tagline,
  titleId,
  cardClassName = '',
}: AuthLayoutProps) {
  return (
    <div
      className="flex min-h-screen flex-col bg-streamix-background bg-cover bg-center bg-no-repeat"
      style={{
        backgroundImage:
          'linear-gradient(rgba(0, 5, 18, 0.35), rgba(0, 5, 18, 0.65)), url("/img/background/streamix-background.png")',
      }}
    >
      <main className="grid min-w-0 flex-1 grid-cols-1 place-items-center px-4 py-8 sm:px-5 sm:py-12">
        <div className="w-full min-w-0 max-w-[510px]">
          <Brand tagline={tagline} />

          <section
            aria-labelledby={titleId}
            className={[
              'ui-enter min-w-0 rounded-[22px] border border-streamix-accent',
              'bg-streamix-panel px-[22px] py-[30px]',
              'shadow-[0_8px_24px_rgba(0,0,0,0.25)]',
              'sm:rounded-[28px] sm:px-10 sm:py-[38px]',
              cardClassName,
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {children}
          </section>
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
