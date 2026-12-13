# Progreso y resumen de procesamiento
Actualizado: 22/10/2026.

## Reglas de inclusión y conteo
- Pendientes, ejecutándose y reintentos programados: sin límite de antigüedad.
- Completados y errores: última actualización dentro de las últimas 24 horas, inclusive el límite.
- Análisis: uploaded/probing permanecen activos; probed/ready se presentan como Analizado y usan la ventana de 24 horas.
- No se incluyen cancelados. Las tareas de limpieza finalizadas son auxiliares completadas.
- Los trabajos se agrupan por fuente, generación, etapa y pista. Se elige la ejecución más reciente antes de filtrar por antigüedad, conservando la fecha de creación inicial. Un reintento no aumenta el total lógico.
- Para trabajos históricos sin generación se conserva su identidad individual.
- Los conteos incluyen todas las páginas. Las tarjetas de video/audio/subtítulos y el porcentaje consideran únicamente prepare_video, prepare_audio y prepare_subtitle. Análisis, extracción de audio y limpieza se muestran como auxiliares, fuera de ese denominador.
- La ventana es móvil: las cifras pueden variar al salir resultados antiguos o entrar nuevas tareas. No es un porcentaje de finalización histórica de toda la plataforma.

## Captura de avance
FFmpeg usa -progress pipe:1 -stats_period 5 y el frontend consulta cada cinco segundos mientras está visible y en línea. Un solo hook comparte la respuesta entre lista y gráfico; no se añadieron peticiones por tarjeta ni una suscripción Mercure.
El parser admite fragmentos de líneas, usa out_time_us y no acumula toda la salida. Se mantienen los límites de stderr, timeout, heartbeat y detención del subproceso ante pérdida de reclamo.
El handler limita las escrituras de progreso a cada cinco segundos, salvo cambios de fase. Redis guarda un snapshot temporal por UUID de tarea y token del reclamo durante 24 horas. Un intento viejo no puede reemplazar el avance del nuevo.
La conexión se configura con MEDIA_PROGRESS_DSN, con respaldo redis://redis:6379 y tiempos de espera cortos. Su fallo no debe invalidar la conversión: se muestra avance no disponible. Las pruebas usan caché local propia del entorno test.

Porcentaje aproximado = tiempo procesado / duración conocida de la fuente. Se limita a 99 mientras el trabajo sigue en ejecución; Verificando y Publicando son fases separadas. Solo succeeded muestra 100. Sin duración o snapshot se utiliza una barra indeterminada (sin porcentaje ficticio).
El progreso de FFmpeg puede saltar o detenerse temporalmente y no representa el coste de copiar/verificar/publicar.

## Diagnóstico
Cada tarjeta presenta creación, actualización, último heartbeat del worker, último avance e intentos de la ejecución.
Heartbeat de media_job es independiente del avance; updated_at puede cambiar al renovar el reclamo y no significa que el porcentaje haya aumentado.
- Pendiente/retry/uploaded: esperando worker.
- Heartbeat reciente y lease válido: worker activo.
- Lease válido y heartbeat de más de 45 segundos: sin señal reciente.
- Lease ausente/vencido durante running/probing: revisar worker o recuperación.
- Heartbeat activo sin avance durante más de 120 segundos en fase processing: aviso de falta de avance, sin declarar fallo.
- El análisis inicial no tiene heartbeat separado: solo se informa que su lease sigue vigente.
Las marcas horarias sin zona de MySQL se interpretan con el desplazamiento de la sesión de MySQL, no como UTC por defecto. El navegador presenta fechas según el idioma.

## Contrato
GET /api/admin/processing mantiene autenticación administrativa y Cache-Control private,no-store.
Cada fila agrega createdAt, heartbeatAt, lockedUntil, workerSignal y progress {percent,phase,lastAdvanceAt,reportedAt}.
El sobre agrega serverTime y summary:
- total
- byType {video,audio,subtitle,other}
- byStatus {pending,running,completed,analyzed,failed}
- preparation {total,completed}
No se exponen tokens de reclamo ni rutas privadas. No hay migración MySQL.

## Operación
Los procesos FFmpeg ya iniciados no pueden adoptar -progress retroactivamente. Mostrarán estado y lease/heartbeat hasta terminar. Los nuevos trabajos usan el progreso al recargarse los workers.
Se solicitó messenger:stop-workers para salida ordenada al finalizar el mensaje actual, con reinicio por la política existente de Docker. No se forzó la detención ni recuperación de la conversión real en curso.

## Pruebas
- PHP: 9 pruebas / 93 aserciones (parser, caché por intento, fallo de caché, FFmpeg real sintético, resumen global/24h, 99/100, zona horaria, cola y reintentos).
- Pipeline y almacenamiento: 6 pruebas / 208 aserciones, video real sintético con doble audio, captura desde handler, publicación, mensajes duplicados y retirada/limpieza.
- Frontend completo: 363 correctas y 1 integración opcional omitida, --maxWorkers=2.
- Navegador: 8 casos correctos de progreso, cola y reintentos; capturas 390,768,1366 px. Datos API simulados.
- Lint, build, TypeScript e2e, lint YAML y contenedor correctos. El build avisa del tamaño de los chunks principal y HLS; no se añadió ninguna librería de gráficos.
Las pruebas usan fixtures en MySQL _test y archivos sintéticos temporales; no convierten ni eliminan películas del usuario.

## Recuperación desde el dashboard
El botón Recuperar tarea aparece para trabajos media_job running con bloqueo vencido, según el backend. No se ofrece para una tarea con heartbeat atrasado pero lease todavía válido ni para análisis de video_source.
POST /api/admin/processing/{jobPublicId}/recover exige permisos administrativos y reutiliza recoverExpired del coordinador. Un estado renovado entre consulta y click devuelve 409 sin alterarlo. Una tarea inexistente devuelve 404.
La recuperación invalida el reclamo anterior y utiliza el outbox y la espera de reintento existentes (normalmente 60 o 120 segundos). La ejecución anterior no puede publicar con su token invalidado. No reinicia contenedores ni reejecuta tareas hermanas.
La respuesta informa retry, failed (presupuesto de intentos agotado) o cancelled (fuente/generación ya no vigente). El frontend distingue esas situaciones. En failed se mantiene Reintentar para las etapas compatibles; no se incrementa automáticamente el presupuesto de intentos.
Se solicita confirmación antes de recuperar. La etapa comienza desde su entrada, no desde el porcentaje previo. availableAt permite mostrar cuándo está programado el próximo intento.
Las pruebas de recuperación usan fixtures aislados y API simulada; no se recuperó automáticamente la tarea real del usuario.

## Presentación compacta y filtros
Cada fila muestra miniatura (respaldo: póster de temporada, luego serie), título, nombre de archivo, etapa/idioma, barra y estado. La actualización relativa se recalcula con serverTime en cada consulta, sin temporizadores de un segundo.
Las fechas completas, señal, último avance, intentos y explicación del error permanecen disponibles en Opciones de tarea > Ver detalles. Las advertencias importantes de worker siguen visibles sin desplegar.
El menú de tres puntos ofrece solo Recuperar tarea o Reintentar cuando el backend lo autoriza, además de Ver/Ocultar detalles. Admite teclado, Escape con devolución de foco y cierre al pulsar fuera. Un diálogo de recuperación abierto conserva su manejo de Escape y no se cierra por el listener del menú.
Los filtros Todas, En proceso, Pendientes, Completadas, Analizadas y Con errores consultan status=all|running|pending|completed|analyzed|failed en el servidor, sobre todo el conjunto y antes de paginar. Cambiar filtro vuelve a página 1.
summary conserva todos los conteos globales; pagination.total corresponde únicamente al filtro seleccionado. Las reglas de 24 horas y agrupación lógica no cambian. El cliente valida que el total filtrado corresponda al contador global de ese estado.
El contrato agrega image, URL de imagen de presentación o null. Una imagen rota se sustituye por un icono ligero. No hay migración ni dependencias nuevas.
No se añadieron estimaciones de tiempo restante ni velocidad. Un error nunca se presenta como 100 % de éxito.
Pruebas adicionales: filtros y respaldo de imagen en MySQL _test; menú/imagen rota/porcentajes en pruebas de React; capturas y teclado en 390,768,1366 px. Los casos de recuperación y reintento de navegador se adaptaron para acceder desde el menú.

Validación del listado compacto: 6 pruebas backend / 104 aserciones y 13 casos de navegador correctos; 18 pruebas enfocadas React correctas, lint/build y TypeScript e2e correctos. La prueba de métricas del dashboard se limitó a su bloque de cuatro tarjetas: los contadores de procesamiento sin respuesta válida deben poder mostrar un marcador de datos desconocidos.

Resultado final tras el rediseño compacto: suite frontend completa con 370 pruebas correctas y 1 integración opcional omitida (--maxWorkers=2); lint y build finales correctos.


### Subtítulos incompatibles: advertencia no bloqueante
Las tareas de subtítulos de imagen (por ejemplo DVD/PGS) o códecs no admitidos
terminan como `succeeded` con `output_metadata.warningCode=media.subtitle_codec_unsupported`.
La pista queda `missing`, sin URL reproducible, y conserva el motivo en
`processing_error`. Se emite `video_track.processing_warning`.
La cola los cuenta entre las completadas y presenta «Completada con advertencia»
en ámbar, con la explicación para aportar una pista SRT/VTT.
No se ejecuta OCR ni se simula una pista convertida.

Video y todos los audios necesarios deben finalizar correctamente antes de activar
la fuente. Los errores reales de FFmpeg/validación en formatos admitidos siguen
bloqueando la publicación. Para cada etapa/pista/generación se considera la ejecución
más reciente; un fallo histórico sustituido por un reintento exitoso no bloquea.

La regresión del pipeline procesa un video sintético, dos audios y un subtítulo DVD
incompatible, verifica duración/miniatura/publicación y la advertencia persistida.
Los tests de React verifican la advertencia en español e inglés.
No requiere migraciones.
