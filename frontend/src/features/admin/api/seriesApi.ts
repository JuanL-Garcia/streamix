import type { InterfaceLocale } from '../../../i18n/locales'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'
import { ApiError } from '../../../shared/api/ApiError'

export type SeriesItem = {
  id: number
  title: string | null
  slug: string | null
  poster: string | null
  tags: string[]
  ageLabel: string | null
  isPublished: boolean
  updatedAt: string | null
}

export type SeriesPage = {
  data: SeriesItem[]
  pagination: {
    page: number
    limit: number
    total: number
    pages: number
  }
}

export type TagOption = {
  code: string
  name: string | null
  slug?: string | null
}

export const pageSizes = [10, 25, 50] as const

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function integer(value: unknown, minimum: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= minimum
  )
}

function isSeries(value: unknown): value is SeriesItem {
  return (
    record(value) &&
    integer(value.id, 1) &&
    nullableString(value.title) &&
    nullableString(value.slug) &&
    nullableString(value.poster) &&
    nullableString(value.ageLabel) &&
    nullableString(value.updatedAt) &&
    typeof value.isPublished === 'boolean' &&
    Array.isArray(value.tags) &&
    value.tags.every(tag => typeof tag === 'string')
  )
}

function isSeriesPage(value: unknown): value is SeriesPage {
  return (
    record(value) &&
    Array.isArray(value.data) &&
    value.data.every(isSeries) &&
    record(value.pagination) &&
    integer(value.pagination.page, 1) &&
    integer(value.pagination.limit, 1) &&
    integer(value.pagination.total, 0) &&
    integer(value.pagination.pages, 0)
  )
}

function invalidResponse(status: number): ApiError {
  return new ApiError({
    kind: 'response',
    status,
    code: 'INVALID_RESPONSE',
    message: 'Unexpected catalog response.',
  })
}

function positivePage(value: string | null): number {
  if (!value || !/^[1-9]\d*$/.test(value)) return 1

  const page = Number(value)
  return Number.isSafeInteger(page) ? page : 1
}

/**
 * Conserva únicamente filtros conocidos y valores admitidos.
 * El filtro de etiqueta usa un código canónico estable entre idiomas.
 */
export function normalizeSeriesQuery(
  input: URLSearchParams,
): URLSearchParams {
  const query = new URLSearchParams()

  const search = input.get('search')?.trim().slice(0, 200)
  const ageRating = input.get('ageRating')
  const publication = input.get('isPublished')
  const sort = input.get('sort')
  const order = input.get('order')
  const limit = Number(input.get('limit') ?? 10)

  const tags = [...new Set(
    input.getAll('tag')
      .map(value => value.trim())
      .filter(Boolean),
  )].sort()

  if (search) query.set('search', search)

  if (ageRating && ['0', '7', '13', '17', '18'].includes(ageRating)) {
    query.set('ageRating', ageRating)
  }

  if (publication === '0' || publication === '1') {
    query.set('isPublished', publication)
  }

  for (const tag of tags) {
    query.append('tag', tag)
  }

  query.set('match', input.get('match') === 'any' ? 'any' : 'all')
  query.set('sort', sort === 'title' ? 'title' : 'updatedAt')
  query.set('order', order === 'ASC' ? 'ASC' : 'DESC')
  query.set('page', String(positivePage(input.get('page'))))
  query.set(
    'limit',
    String(pageSizes.some(size => size === limit) ? limit : 10),
  )

  return query
}

export function seriesListUrl(
  queryString: string,
  locale: InterfaceLocale,
): string {
  const query = normalizeSeriesQuery(new URLSearchParams(queryString))
  const tags = query.getAll('tag')

  query.delete('tag')

  for (const tag of tags) {
    query.append('tags[]', tag)
  }

  query.set('locale', locale)

  return `/api/series?${query.toString()}`
}

export async function listSeries(
  request: PrivateRequest,
  url: string,
  signal: AbortSignal,
): Promise<SeriesPage> {
  const response = await request<unknown>(url, { signal })

  if (response.status !== 200 || !isSeriesPage(response.data)) {
    throw invalidResponse(response.status)
  }

  return response.data
}

export async function listTagOptions(
  request: PrivateRequest,
  locale: InterfaceLocale,
  signal: AbortSignal,
): Promise<TagOption[]> {
  const options = new Map<string, TagOption>()

  for (let page = 1; ; page++) {
    const query = new URLSearchParams({
      locale,
      page: String(page),
      limit: '100',
    })

    const response = await request<unknown>(
      `/api/tags?${query.toString()}`,
      { signal },
    )

    const body = response.data

    if (
      response.status !== 200 ||
      !record(body) ||
      !Array.isArray(body.data) ||
      !record(body.pagination) ||
      !integer(body.pagination.pages, 0)
    ) {
      throw invalidResponse(response.status)
    }

    for (const item of body.data) {
      if (
        !record(item) ||
        typeof item.code !== 'string' ||
        !nullableString(item.name)
      ) {
        throw invalidResponse(response.status)
      }

      options.set(item.code, {
        code: item.code,
        name: item.name,
        slug: typeof item.slug === 'string' ? item.slug : null,
      })
    }

    if (page >= body.pagination.pages) {
      return [...options.values()]
    }
  }
}
