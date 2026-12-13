/** Conserva código, estado y detalles de un fallo HTTP para que la interfaz pueda interpretarlo. */
export type ApiErrorKind = 'http' | 'network' | 'response'

export type FieldErrors = Record<string, string>

type ApiErrorOptions = {
  kind: ApiErrorKind
  status: number
  code: string
  message: string
  verification?: unknown
  fieldErrors?: FieldErrors
  retryAfterSeconds?: number
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number
  readonly code: string
  readonly verification: unknown
  readonly fieldErrors: FieldErrors
  readonly retryAfterSeconds: number | undefined

  constructor({
    kind,
    status,
    code,
    message,
    verification,
    fieldErrors = {},
    retryAfterSeconds,
  }: ApiErrorOptions) {
    super(message)

    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.code = code
    this.verification = verification
    this.fieldErrors = fieldErrors
    this.retryAfterSeconds = retryAfterSeconds
  }
}
