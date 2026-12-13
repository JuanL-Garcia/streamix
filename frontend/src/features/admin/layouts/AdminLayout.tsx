import AppFooter from '../../../shared/components/AppFooter'
import { useEffect, useId, useRef } from 'react'
import { useNavigate } from 'react-router'
import SeriesSearch from '../components/SeriesSearch'
import { normalizeSeriesQuery } from '../api/seriesApi'
import type { ReactNode } from 'react'
import { useI18n } from '../../../i18n/useI18n'
import AdminNavigation from '../components/AdminNavigation'
import AdminAccountMenu from '../components/AdminAccountMenu'

type AdminLayoutProps = {
  children: ReactNode
  search?: ReactNode
}

export default function AdminLayout({
  children,
  search,
}: AdminLayoutProps) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const searchFormId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')

    const closeOnDesktop = () => {
      if (desktop.matches) dialogRef.current?.close()
    }

    desktop.addEventListener('change', closeOnDesktop)

    return () => {
      desktop.removeEventListener('change', closeOnDesktop)
    }
  }, [])

  return (
    <div className="min-h-screen min-w-0 bg-streamix-background">
      <a
        href="#admin-content"
        className="sr-only z-50 rounded-lg bg-streamix-primary p-3
          text-white focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
      >
        {t('common.skipToContent')}
      </a>

      <aside
        className="fixed inset-y-0 start-0 z-20 hidden w-64
          overflow-y-auto border-e border-streamix-border
          bg-streamix-panel lg:block"
      >
        <AdminNavigation />
      </aside>

      <dialog
        ref={dialogRef}
        aria-label={t('admin.navigation')}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close()
          }
        }}
        className="fixed inset-y-0 start-0 end-auto m-0
          h-dvh max-h-dvh w-[min(20rem,calc(100vw-2rem))]
          max-w-none border-0 border-e border-streamix-border
          bg-streamix-panel p-0 text-streamix-text
          backdrop:bg-black/65"
      >
        <div className="flex min-h-full flex-col">
          <div className="flex justify-end px-5 pt-4">
            <button
              type="button"
              aria-label={t('admin.closeNavigation')}
              onClick={() => dialogRef.current?.close()}
              className="min-h-11 rounded-lg border
                border-streamix-border px-3 text-sm
                focus-visible:outline-2
                focus-visible:outline-streamix-accent"
            >
              {/*t('admin.closeNavigation')*/}
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          <div className="flex flex-1 flex-col [&>div]:flex-1">
            <AdminNavigation
              onNavigate={() => dialogRef.current?.close()}
            />
          </div>
        </div>
      </dialog>

      <div className="flex min-h-screen min-w-0 flex-col lg:ms-64">
        <header
          className="border-b border-streamix-border
            bg-streamix-panel/80 px-4 py-4 sm:px-6 lg:px-8"
        >
          <div
            className="mx-auto flex max-w-[1600px] flex-wrap
              items-center gap-3"
          >
            <button
              type="button"
              aria-label={t('admin.openNavigation')}
              aria-haspopup="dialog"
              onClick={() => dialogRef.current?.showModal()}
              className="min-h-11 rounded-xl border
                border-streamix-border px-3 text-sm
                focus-visible:outline-2
                focus-visible:outline-streamix-accent lg:hidden"
            >
              {/*t('admin.openNavigation')*/}
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="6" y2="6" />
                <line x1="4" x2="20" y1="18" y2="18" />
              </svg>
            </button>

            <div className="ms-auto">
              <AdminAccountMenu />
            </div>

            <div
              className="order-last w-full min-w-0
                lg:order-first lg:w-auto lg:max-w-xl lg:flex-1"
            >
              {search ?? (
                <form
                  id={searchFormId}
                  onSubmit={event => {
                    event.preventDefault()
                    const form = new FormData(event.currentTarget)
                    const query = normalizeSeriesQuery(new URLSearchParams({
                      search: String(form.get('search') ?? ''),
                    }))
                    navigate('/admin/series?' + query.toString())
                  }}
                >
                  <SeriesSearch formId={searchFormId} defaultValue="" />
                </form>
              )}

            </div>
          </div>
        </header>

        <main
          id="admin-content"
          tabIndex={-1}
          className="mx-auto w-full min-w-0 max-w-[1600px] flex-1
            px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </main>
        <AppFooter />
      </div>
    </div>
  )
}
