/** Envía archivos con progreso y cancelación sin bloquear la navegación de la aplicación. */
export function sendMultipart(
  url: URL,
  method: string,
  headers: Headers,
  body: FormData,
  signal: AbortSignal | undefined,
  onProgress: (loaded: number, total: number | null) => void,
): Promise<Response> {
  // Limita el envío autenticado al mismo origen y al espacio de rutas de la API.
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/'))
    throw new TypeError('Expected a same-origin API URL')
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    let settled = false
    // Resuelve la transferencia una sola vez y retira los eventos para evitar respuestas duplicadas.
    const finish = (error?: unknown, response?: Response) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', abort)
      xhr.upload.onprogress = null
      xhr.onload = null
      xhr.onerror = null
      xhr.onabort = null
      if (error) reject(error)
      else resolve(response!)
    }
    const abort = () => {
      xhr.abort()
      finish(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    if (signal?.aborted) {
      finish(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      return
    }
    xhr.open(method, url.href)
    headers.forEach((value, name) => xhr.setRequestHeader(name, value))
    xhr.upload.onprogress = (event) =>
      onProgress(event.loaded, event.lengthComputable ? event.total : null)
    xhr.onerror = () => finish(new TypeError('Network request failed'))
    xhr.onabort = () => finish(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    xhr.onload = () => {
      try {
        // Rechaza redirecciones inesperadas para no aceptar como válida una respuesta de otro destino.
        const destination = new URL(xhr.responseURL || url.href)
        if (destination.origin !== url.origin || destination.pathname !== url.pathname)
          throw new TypeError('Unexpected upload redirect')
        const responseHeaders = new Headers()
        for (const line of xhr
          .getAllResponseHeaders()
          .trim()
          .split(/[\r\n]+/)) {
          const colon = line.indexOf(':')
          if (colon > 0) responseHeaders.append(line.slice(0, colon), line.slice(colon + 1).trim())
        }
        finish(
          undefined,
          new Response(xhr.status === 204 ? null : xhr.responseText, {
            status: xhr.status,
            headers: responseHeaders,
          }),
        )
      } catch (error) {
        finish(error)
      }
    }
    signal?.addEventListener('abort', abort, { once: true })
    try {
      xhr.send(body)
    } catch (error) {
      finish(error)
    }
  })
}
