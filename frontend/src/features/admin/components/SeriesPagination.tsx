/** Construye los controles de paginación conservando los filtros de la consulta. */
import { Link } from 'react-router'
import Button from '../../../shared/components/Button'
import { useI18n } from '../../../i18n/useI18n'
import { paginationItems } from '../utils/pagination'

type SeriesPaginationProps = {
  pathname?: string
  ariaLabel?: string
  page: number
  pages: number
  queryString: string
  onPageChange: (page: number) => void
}

export default function SeriesPagination({
  pathname = '/admin/series',
  ariaLabel,
  page,
  pages,
  queryString,
  onPageChange,
}: SeriesPaginationProps) {
  const { t, formatNumber } = useI18n()

  if (pages < 1) return null

  function destination(number: number) {
    const query = new URLSearchParams(queryString)
    query.set('page', String(number))

    return {
      pathname,
      search: `?${query.toString()}`,
    }
  }

  return (
    <nav
      aria-label={ariaLabel ?? t('admin.seriesPagination')}
      className="mt-5 flex flex-wrap items-center justify-center gap-2"
    >
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, Math.min(page - 1, pages)))}
      >
        {t('admin.previousPage')}
      </Button>

      <ol className="flex flex-wrap items-center justify-center gap-1">
        {paginationItems(page, pages).map((item, index) => (
          <li key={typeof item === 'number' ? item : `gap-${index}`}>
            {item === 'gap' ? (
              <span
                aria-hidden="true"
                className="inline-flex min-h-11 items-center
                  px-2 text-streamix-muted sm:min-h-9"
              >
                …
              </span>
            ) : (
              <Link
                to={destination(item)}
                aria-current={item === page ? 'page' : undefined}
                aria-label={t('admin.goToPage').replace('{page}', formatNumber(item))}
                className={[
                  'ui-interactive inline-flex min-h-11 min-w-11',
                  'items-center justify-center rounded-lg border',
                  'px-2 text-sm font-semibold sm:min-h-9 sm:min-w-9',
                  'focus-visible:outline-2 focus-visible:outline-offset-2',
                  'focus-visible:outline-streamix-accent',
                  item === page
                    ? 'border-streamix-accent bg-streamix-primary text-white'
                    : 'border-streamix-border bg-streamix-panel text-streamix-muted hover:border-streamix-accent',
                ].join(' ')}
              >
                {formatNumber(item)}
              </Link>
            )}
          </li>
        ))}
      </ol>

      <Button
        variant="secondary"
        size="sm"
        disabled={page >= pages}
        onClick={() => onPageChange(page + 1)}
      >
        {t('admin.nextPage')}
      </Button>

      <p className="w-full text-center text-xs text-streamix-muted">
        {t('admin.pageCount')
          .replace('{page}', formatNumber(page))
          .replace('{pages}', formatNumber(pages))}
      </p>
    </nav>
  )
}
