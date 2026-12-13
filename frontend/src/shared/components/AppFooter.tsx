/** Comparte enlaces informativos, documentación y versión en los distintos marcos de la aplicación. */
import { NavLink } from 'react-router'
import { useI18n } from '../../i18n/useI18n'
import { APP_VERSION } from '../config/release'

export default function AppFooter() {
  const { t } = useI18n()
  const linkClass =
    'inline-flex min-h-11 items-center rounded px-1 text-sm transition-colors hover:text-streamix-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-streamix-accent aria-[current=page]:text-streamix-accent'
  return (
    <footer className="border-t border-streamix-border bg-streamix-background px-4 py-3 text-streamix-muted sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <nav
          aria-label={t('common.footerNavigation')}
          className="flex flex-wrap items-center gap-x-6"
        >
          <NavLink to="/about" className={linkClass}>
            {t('common.about')}
          </NavLink>
          <a
            href="https://github.com/JuanL-Garcia/streamix/blob/main/README.md"
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            {t('common.documentation')}
            <svg
              aria-hidden="true"
              className="ms-2"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" />
            </svg>
          </a>
          <NavLink to="/terminos" className={linkClass}>
            {t('legal.termsTitle')}
          </NavLink>
          <NavLink to="/privacidad" className={linkClass}>
            {t('legal.privacyTitle')}
          </NavLink>
        </nav>
        <p className="text-xs">© 2026 Streamix</p>
        <p className="flex min-h-11 items-center gap-2 text-xs">
          <span className="font-semibold tracking-wider text-streamix-text">
            STREAM<span className="text-streamix-accent">IX</span>
          </span>
          <span>
            {t('common.version')} {APP_VERSION}
          </span>
        </p>
      </div>
    </footer>
  )
}
