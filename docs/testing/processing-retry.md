# Reintento manual de procesamiento
Actualizado: 20/10/2026.

## Uso
En cada tarjeta fallida compatible del dashboard aparece Reintentar. Solo actúa sobre esa tarea/pista, no sobre todas las tareas del video. Se conservan los audios listos y las conversiones en curso.
La cola muestra idioma, codec y código del fallo cuando están disponibles. No se permite pausar ni continuar trabajos en esta implementación.

## Contrato
POST /api/admin/processing/{jobPublicId}/retry, con Bearer administrativo; ROLE_ADMIN o ROLE_SUPER_USER.
Sin cuerpo. Respuesta 200: data.jobPublicId (nuevo UUID) y data.status = pending.
401/403: autenticación/permisos; 404: tarea inexistente; 409: estado no admisible, fuente retirada/desactualizada, generación obsoleta, pista lista, intento activo/completado o subtítulo incompatible.
GET /api/admin/processing conserva su contrato y agrega canRetry, errorCode, trackLocale y trackCodec.

## Garantías
- Solo prepare_video, prepare_audio y prepare_subtitle fallidos; no probe, extract_audio, cleanup_source ni tareas canceladas/completadas/activas.
- Bloquea video, fuente, tarea y pista en el mismo orden del coordinador.
- Comprueba pertenencia de la pista, generación y fuente vigente/publicada.
- Conserva la tarea fallida y sus intentos: crea otra ejecución con identidad/deduplicación nuevas y el mismo input de servidor.
- Nuevo trabajo y mensaje outbox se escriben en una transacción; no se envía directamente a Redis desde el controlador.
- Reintentos simultáneos de la misma etapa/pista se serializan; un intento activo o terminado de esa generación impide duplicados.
- El coordinador existente mantiene sus tres intentos automáticos por nueva ejecución. Un reintento manual posterior vuelve a ser una decisión explícita del administrador.
- El cliente deshabilita el botón durante el envío, cancela al desmontar y recarga la cola después del éxito.
- Si la respuesta se pierde, el servidor sigue impidiendo crear otra tarea mientras la anterior esté activa o terminada.

## Límites de subtítulos
El conversor actual prepara texto (subrip, ass, ssa, webvtt, mov_text, text); subtítulos externos limitados a subrip/webvtt.
dvd_subtitle es imagen y no se convierte a WebVTT con el flujo actual. Reintentar no hace OCR. La interfaz explica el límite y no ofrece reintento para ese formato. Se requiere una pista de texto compatible o un desarrollo distinto, fuera del alcance actual.
Un reintento ejecuta de nuevo esa etapa desde su entrada, no continúa un FFmpeg pausado.
No se borra el original ni se cambia la retención de archivos.

## Diagnóstico real, solo lectura
La fuente reportada tiene dos audios AC3 listos (extracción y preparación completadas) y dos pistas dvd_subtitle con trabajos fallidos. No se modificaron ni relanzaron esas tareas reales durante esta implementación.

## Validación
- Backend: ProcessingRetryTest y ProcessingQueueTest, 4 pruebas y 61 aserciones en MySQL _test aislado.
- Frontend: processingRetry.test.tsx, 4 pruebas de solicitud precisa, respuesta, error e identidad.
- Navegador: processing-retry.spec.ts (es/en) y regresiones processing-notifications.spec.ts (390/768/1366).
- Lint y build frontend, TypeScript e2e, sintaxis PHP, lint YAML y lint del contenedor.
Pruebas de navegador con API simulada; pruebas PHP con fixtures propios, sin tocar medios reales.
