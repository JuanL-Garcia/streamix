/** Normaliza las respuestas de procesos multimedia y solicita reintentos o recuperación. */
export type ProcessingFilter = 'all' | 'pending' | 'running' | 'completed' | 'analyzed' | 'failed'
import { ApiError } from '../../../shared/api/ApiError'
import type { PrivateRequest } from '../../auth/types/privateRequest.types'

export type ProcessingSummary = {
  total: number
  byType: { video: number; audio: number; subtitle: number; other: number }
  byStatus: {
    pending: number
    running: number
    completed: number
    analyzed: number
    failed: number
  }
  preparation: { total: number; completed: number }
}
export type ProcessingItem = {
  image?: string | null
  canRecover?: boolean
  availableAt?: string | null
  createdAt?: string
  heartbeatAt?: string | null
  lockedUntil?: string | null
  workerSignal?: string
  progress?: {
    percent: number | null
    phase: string | null
    lastAdvanceAt: string | null
    reportedAt: string | null
  }

  canRetry?: boolean
  warningCode?: string | null
  errorCode?: string | null
  trackLocale?: string | null
  trackCodec?: string | null
  id: string
  sourcePublicId: string
  videoPublicId: string
  filename: string | null
  title: string | null
  stage: string
  status: string
  updatedAt: string
  attempts: number
  active: boolean
  seriesId: number | null
}
export type ProcessingPage = {
  summary?: ProcessingSummary
  serverTime?: string
  data: ProcessingItem[]
  pagination: { page: number; limit: number; total: number; pages: number }
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function integer(value: unknown, minimum = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
}
function date(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}
function summary(value: unknown): boolean {
  if (
    !record(value) ||
    !integer(value.total) ||
    !record(value.byType) ||
    !record(value.byStatus) ||
    !record(value.preparation)
  )
    return false
  const types = ['video', 'audio', 'subtitle', 'other'].map(
    (key) => (value.byType as Record<string, unknown>)[key],
  )
  const statuses = ['pending', 'running', 'completed', 'analyzed', 'failed'].map(
    (key) => (value.byStatus as Record<string, unknown>)[key],
  )
  return (
    types.every((v) => integer(v)) &&
    statuses.every((v) => integer(v)) &&
    (types as number[]).reduce((a, b) => a + b, 0) === value.total &&
    (statuses as number[]).reduce((a, b) => a + b, 0) === value.total &&
    integer(value.preparation.total) &&
    integer(value.preparation.completed) &&
    value.preparation.completed <= value.preparation.total &&
    value.preparation.total === (types[0] as number) + (types[1] as number) + (types[2] as number)
  )
}
function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}
function item(value: unknown): value is ProcessingItem {
  return (
    record(value) &&
    typeof value.id === 'string' &&
    typeof value.sourcePublicId === 'string' &&
    typeof value.videoPublicId === 'string' &&
    nullableText(value.filename) &&
    nullableText(value.title) &&
    typeof value.stage === 'string' &&
    typeof value.status === 'string' &&
    typeof value.updatedAt === 'string' &&
    Number.isFinite(Date.parse(value.updatedAt)) &&
    (value.warningCode === undefined || nullableText(value.warningCode)) &&
    (value.image === undefined || nullableText(value.image)) &&
    (value.createdAt === undefined || date(value.createdAt)) &&
    (value.heartbeatAt === undefined || value.heartbeatAt === null || date(value.heartbeatAt)) &&
    (value.lockedUntil === undefined || value.lockedUntil === null || date(value.lockedUntil)) &&
    (value.progress === undefined ||
      (record(value.progress) &&
        (value.progress.percent === null ||
          (integer(value.progress.percent) && value.progress.percent <= 100)) &&
        nullableText(value.progress.phase) &&
        (value.progress.lastAdvanceAt === null || date(value.progress.lastAdvanceAt)) &&
        (value.progress.reportedAt === null || date(value.progress.reportedAt)))) &&
    integer(value.attempts) &&
    typeof value.active === 'boolean' &&
    (value.seriesId === null || integer(value.seriesId, 1))
  )
}
export async function loadProcessingQueue(
  request: PrivateRequest,
  locale: string,
  page: number,
  signal: AbortSignal,
  filter: ProcessingFilter = 'all',
): Promise<ProcessingPage> {
  const query = new URLSearchParams({ locale, page: String(page), limit: '20' })
  if (filter !== 'all') query.set('status', filter)
  const response = await request<unknown>('/api/admin/processing?' + query.toString(), { signal })
  const body = response.data
  if (
    response.status !== 200 ||
    !record(body) ||
    !Array.isArray(body.data) ||
    !body.data.every(item) ||
    !record(body.pagination) ||
    !integer(body.pagination.page, 1) ||
    !integer(body.pagination.limit, 1) ||
    !integer(body.pagination.total) ||
    !integer(body.pagination.pages) ||
    (body.summary !== undefined &&
      (!summary(body.summary) ||
        (filter === 'all'
          ? (body.summary as ProcessingSummary).total !== body.pagination.total
          : (body.summary as ProcessingSummary).byStatus[filter] !== body.pagination.total))) ||
    (body.serverTime !== undefined && !date(body.serverTime))
  ) {
    throw new ApiError({
      kind: 'response',
      status: response.status,
      code: 'INVALID_RESPONSE',
      message: 'Unexpected processing queue response.',
    })
  }
  return body as ProcessingPage
}

export async function retryProcessing(request: PrivateRequest, id: string, signal: AbortSignal) {
  if (!/^job:[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid media job identifier')
  const response = await request<unknown>('/api/admin/processing/' + id.slice(4) + '/retry', {
    method: 'POST',
    signal,
  })
  const body = response.data
  if (
    response.status !== 200 ||
    !record(body) ||
    !record(body.data) ||
    body.data.status !== 'pending' ||
    typeof body.data.jobPublicId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(body.data.jobPublicId)
  ) {
    throw new ApiError({
      kind: 'response',
      status: response.status,
      code: 'INVALID_RESPONSE',
      message: 'Invalid retry response.',
    })
  }
}

export async function recoverProcessing(
  request: PrivateRequest,
  id: string,
  signal: AbortSignal,
): Promise<'retry' | 'failed' | 'cancelled'> {
  if (!/^job:[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid media job identifier')
  const response = await request<unknown>('/api/admin/processing/' + id.slice(4) + '/recover', {
    method: 'POST',
    signal,
  })
  const body = response.data
  if (
    response.status !== 200 ||
    !record(body) ||
    !record(body.data) ||
    body.data.jobPublicId !== id.slice(4) ||
    !['retry', 'failed', 'cancelled'].includes(String(body.data.status))
  )
    throw new ApiError({
      kind: 'response',
      status: response.status,
      code: 'INVALID_RESPONSE',
      message: 'Invalid recovery response.',
    })
  return body.data.status as 'retry' | 'failed' | 'cancelled'
}
