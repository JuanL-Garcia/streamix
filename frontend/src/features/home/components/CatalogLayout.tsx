/** Comparte encabezado, búsqueda y navegación del catálogo, incluidos los menús adaptables. */
import AppFooter from '../../../shared/components/AppFooter'
import { useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import StreamixMark from '../../../shared/components/StreamixMark'
import SeriesSearch from '../../admin/components/SeriesSearch'
import SessionActions from '../../auth/components/SessionActions'
import { useAuth } from '../../auth/hooks/useAuth'
import { useI18n } from '../../../i18n/useI18n'
import { genres } from '../catalog'

function NavIcon({ kind }: { kind: string }) {
  const paths: Record<string, string[]> = {
    account: ['M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0', 'M4 21v-2a8 8 0 0 1 16 0v2'],
    'release-notes': ['M6 3h9l4 4v14H6Z', 'M14 3v5h5M9 12h7m-7 4h7'],
    action: ['m5 3 16 16-2 2L3 5Z', 'm3 17 4 4m-2-2 5-5m6-6 5-5m-4 0h4v4'],
    comedy: ['M3 4h8v7a4 4 0 0 1-8 0Z', 'M13 8h8v8a4 4 0 0 1-8 0Z', 'M5 10q2 3 4 0m6 6q2-3 4 0'],
    drama: ['M4 3h16v10c0 5-8 8-8 8s-8-3-8-8Z', 'M7 8h2m6 0h2m-9 7q4-4 8 0'],
    'science-fiction': [
      'M8 16c-7-1-7-5 0-8s15-1 12 3-16 9-16 4S14 1 17 4s2 16-2 16S5 8 8 4',
      'M12 11v2',
    ],
    horror: ['M5 20V9a7 7 0 0 1 14 0v11l-4-2-3 3-3-3Z', 'M9 8v3m6-3v3'],
    anime: ['m4 13-1-9 7 4h4l7-4-1 9a8 8 0 0 1-16 0Z', 'M8 12h1m6 0h1m-6 4 2 2 2-2'],
    documentary: ['M3 5h18v14H3Z', 'm10 9 5 3-5 3Z'],
    romance: ['M12 21 3 12C-3 5 7-1 12 6c5-7 15-1 9 6Z'],
    adventure: ['m2 20 7-15 5 10 3-7 5 12Z', 'm7 10 2 2 2-2'],
    adult: ['M5 10h14v11H5Z', 'M8 10V6a4 4 0 0 1 8 0v4m-4 4v3'],
  }
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'home' ? (
        <>
          <path d="m3 10 9-7 9 7v10H3Z" />
          <path d="M9 20v-7h6v7" />
        </>
      ) : kind === 'releases' ? (
        <>
          <rect x="4" y="5" width="16" height="16" rx="3" />
          <path d="M8 3v4m8-4v4M4 11h16m-9 4 4 2-4 2Z" />
        </>
      ) : (
        <>
          {(paths[kind] ?? paths.adventure).map((path, index) => (
            <path key={index} d={path} />
          ))}
        </>
      )}
    </svg>
  )
}
export default function CatalogLayout({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const { state } = useAuth()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const formId = useId()
  const mobile = useRef<HTMLDialogElement>(null)
  const account = useRef<HTMLDetailsElement>(null)
  const adult = state.user?.preferences.adultContentEnabled ?? false
  const genre = params.get('genre')
  const view = params.get('view')
  const nav = (
    <>
      <div className="catalog-nav-links">
        {[
          {
            key: 'home',
            to: '/',
            active: location.pathname === '/' && !genre && !view && !params.has('search'),
          },
          { key: 'releases', to: '/?view=releases', active: view === 'releases' && !genre },
        ].map((item) => (
          <Link
            key={item.key}
            to={item.to}
            onClick={() => mobile.current?.close()}
            className={'catalog-nav-link ' + (item.active ? 'is-active' : '')}
            aria-current={item.active ? 'page' : undefined}
          >
            <NavIcon kind={item.key} />
            {t(item.key === 'home' ? 'catalog.home' : 'catalog.releases')}
          </Link>
        ))}
      </div>
      <p className="mb-3 mt-9 px-4 text-[11px] font-medium uppercase tracking-[.18em] text-streamix-muted">
        {t('catalog.genres')}
      </p>
      <div className="catalog-nav-links">
        {[...genres, ...(adult ? ['adult' as const] : [])].map((key) => (
          <Link
            key={key}
            to={'/?genre=' + key}
            onClick={() => mobile.current?.close()}
            aria-current={genre === key ? 'page' : undefined}
            className={'catalog-nav-link ' + (genre === key ? 'is-active' : '')}
          >
            <NavIcon kind={key} />
            {t(`catalog.${key}`)}
          </Link>
        ))}
      </div>
    </>
  )
  return (
    <div className="catalog-shell">
      <a
        href="#catalog-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 z-50 bg-streamix-panel p-3"
      >
        {t('common.skipToContent')}
      </a>
      <header className="catalog-header">
        <button
          className="catalog-menu-toggle"
          aria-label={t('catalog.openMenu')}
          onClick={() => mobile.current?.showModal()}
        >
          <span aria-hidden="true">☰</span>
        </button>
        <Link to="/" className="catalog-brand" aria-label={t('common.home')}>
          <StreamixMark className="h-10 w-9" />
          <span>
            STREAM<span className="text-streamix-accent">IX</span>
          </span>
        </Link>
        <form
          id={formId}
          className="catalog-search"
          onSubmit={(event) => {
            event.preventDefault()
            const next = new URLSearchParams(location.pathname === '/' ? params : undefined)
            const search = String(new FormData(event.currentTarget).get('search') ?? '')
              .trim()
              .slice(0, 200)
            if (search) next.set('search', search)
            else next.delete('search')
            next.delete('page')
            if (location.pathname === '/') setParams(next)
            else navigate('/?' + next.toString())
          }}
        >
          <SeriesSearch
            key={params.get('search') ?? ''}
            formId={formId}
            placeholder={t('catalog.searchPlaceholder')}
            defaultValue={params.get('search') ?? ''}
          />
        </form>
        <details
          ref={account}
          className="catalog-account"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && account.current) {
              account.current.open = false
              account.current.querySelector('summary')?.focus()
            }
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              event.currentTarget.open = false
          }}
        >
          <summary
            aria-label={t('admin.account')}
            className="flex cursor-pointer list-none items-center gap-2 rounded-full p-1 focus-visible:outline-2 focus-visible:outline-streamix-accent"
          >
            <span className="catalog-avatar">{state.user?.email.slice(0, 1).toUpperCase()}</span>
            <span aria-hidden="true" className="text-xs text-streamix-muted">
              ⌄
            </span>
          </summary>
          <div className="catalog-account-panel">
            <p className="mb-4 break-all text-xs text-streamix-muted">{state.user?.email}</p>
            <div className="catalog-nav-links catalog-account-links">
              <Link
                to="/account"
                onClick={() => {
                  if (account.current) account.current.open = false
                }}
                aria-current={location.pathname === '/account' ? 'page' : undefined}
                className={
                  'catalog-nav-link ' + (location.pathname === '/account' ? 'is-active' : '')
                }
              >
                <NavIcon kind="account" />
                {t('account.title')}
              </Link>
              <Link
                to="/release-notes"
                onClick={() => {
                  if (account.current) account.current.open = false
                }}
                aria-current={location.pathname === '/release-notes' ? 'page' : undefined}
                className={
                  'catalog-nav-link ' + (location.pathname === '/release-notes' ? 'is-active' : '')
                }
              >
                <NavIcon kind="release-notes" />
                {t('common.releaseNotes')}
              </Link>
            </div>
            <div className="catalog-account-controls">
              <SessionActions stacked />
            </div>
          </div>
        </details>
      </header>
      <aside className="catalog-sidebar" aria-label={t('catalog.navigation')}>
        <nav>{nav}</nav>
      </aside>
      <dialog
        ref={mobile}
        className="catalog-mobile-nav"
        aria-label={t('catalog.navigation')}
        onClick={(event) => {
          if (event.target === event.currentTarget) mobile.current?.close()
        }}
      >
        <button
          className="mb-5 ml-auto block rounded-lg border border-streamix-border px-3 py-2"
          aria-label={t('catalog.closeMenu')}
          onClick={() => mobile.current?.close()}
        >
          ×
        </button>
        <nav>{nav}</nav>
      </dialog>
      <main id="catalog-content" tabIndex={-1} className="catalog-main">
        {children}
      </main>
      <div className="catalog-footer">
        <AppFooter />
      </div>
    </div>
  )
}
