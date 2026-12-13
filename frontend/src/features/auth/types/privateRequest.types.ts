/** Define las opciones de las solicitudes autenticadas, incluida su cancelación. */
import type { HttpOptions, HttpResult } from '../../../shared/api/httpClient'

export type PrivateRequestOptions = Omit<HttpOptions, 'token' | 'locale'>

export type PrivateRequest = <T = unknown>(
  path: string,
  options?: PrivateRequestOptions,
) => Promise<HttpResult<T>>
