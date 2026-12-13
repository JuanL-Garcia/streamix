/** Diccionario de processingRetry: mantiene las mismas claves en español e inglés para traducir la interfaz. */
export const processingRetryMessages = {
  es: {
    processingRetry: 'Reintentar',
    processingRetrySending: 'Encolando…',
    processingRetryQueued: 'Reintento encolado. Las otras tareas continúan sin cambios.',
    processingRetryFailed:
      'No se pudo encolar. La tarea puede haber cambiado, tener otro intento activo o un formato no compatible. Actualiza la cola y vuelve a intentarlo.',
    processingSubtitleUnsupported:
      'Subtítulos de imagen o formato no compatible: reintentar no los convierte a texto. Se necesita una pista SRT/VTT compatible.',
    processingTrack: 'Pista',
    processingFailure: 'Motivo',
  },
  en: {
    processingRetry: 'Retry',
    processingRetrySending: 'Queuing…',
    processingRetryQueued: 'Retry queued. Other jobs continue unchanged.',
    processingRetryFailed:
      'Could not queue the retry. The job may have changed, already have an active retry, or use an unsupported format. Refresh the queue and try again.',
    processingSubtitleUnsupported:
      'Image subtitles or unsupported format: retrying does not convert them to text. A compatible SRT/VTT track is needed.',
    processingTrack: 'Track',
    processingFailure: 'Reason',
  },
}
