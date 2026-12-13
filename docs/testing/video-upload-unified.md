# Subida y edición unificadas de videos

Fecha: 19 de octubre de 2026.

## Comportamiento

Subir video y Editar video usan una sola estructura en EpisodeUploadModal: encabezado con contexto de serie/temporada/episodio, cuatro pestañas, área central desplazable y pie fijo con acciones y confirmación de descarte.

En un nuevo video:
- Información permite número de episodio, título y descripción por idioma y selección/drag-and-drop del archivo.
- Duración, Segmentos, Audio y Subtítulos están deshabilitados hasta que Symfony confirme playbackReady = true.
- Se envía duración inicial cero, compatible con CreateVideoDTO. El procesamiento obtiene la duración real.
- La subida conserva el comportamiento de cierre y notificación tras aceptar correctamente el archivo para procesamiento. Para continuar, se abre Editar en el episodio de la temporada.
- Si falla la subida después de crear el episodio, el ID confirmado se conserva; el reintento hace PATCH al mismo episodio y vuelve a enviar la fuente, sin otro POST de creación.

Al editar un video pendiente, se consulta GET /api/videos/{id}?locale=... cada cinco segundos. La consulta se pausa mientras la página está oculta y se cancela al cerrar el modal. Un error de consulta mantiene las funciones bloqueadas, informa y reintenta. Al confirmar ready, actualiza miniatura y duración y habilita las pestañas sin reemplazar los borradores de traducciones. La actualización automática de duración no se considera un cambio pendiente del usuario.

El reproductor y las pistas no se cargan antes de que el video esté listo ni hasta visitar la pestaña correspondiente. Se conserva la reproducción básica y la ausencia de eventos de avance.

Mientras el video está pendiente, PATCH omite duración y segmentos: no se sobrescriben valores que el procesamiento pudiera estar calculando en paralelo. En un video listo se conservan su edición y validación existentes.

## Traducciones y contrato

Se reutiliza TranslationEditor, el mismo componente de temporadas. Incluye pestañas de idiomas configurados, borradores independientes, contadores, estados y navegación por teclado.

- Idiomas desde supportedLocales, actualmente español e inglés.
- Título no vacío de hasta 255 caracteres, descripción opcional de hasta 2000.
- Al crear debe existir al menos un título; se omiten idiomas vacíos.
- Una descripción sin título bloquea el guardado conservando su borrador.
- Al editar se consulta cada idioma configurado y solo se carga su texto si resolvedLocale coincide exactamente. El fallback nunca se copia como traducción del idioma ausente.
- Se guardan únicamente traducciones nuevas o modificadas; Symfony fusiona las traducciones, conservando las demás y los slugs existentes.
- No se implementa borrado de traducciones. Vaciar el título de una traducción existente bloquea el envío.
- Si falla cargar cualquier idioma se bloquea el guardado; cerrar y reabrir permite volver a intentar la carga.
- Las preferencias de interfaz, audio y subtítulos de la cuenta no se modifican.

CreateVideoDTO todavía exige un title directo además de admitir translations. POST envía el título primario directo y todas las traducciones, usando como locale de la solicitud el idioma primario (el de la interfaz si tiene título; en otro caso, el primero completado). Así se cumple el DTO sin crear una traducción falsa en español cuando solo se captura inglés.

PATCH con traducciones omite title y description directos para evitar que ContentTranslationService sobrescriba accidentalmente el idioma de la interfaz. El consumidor anterior sin translations conserva su contrato.

No hubo modificaciones de Symfony, esquema, rutas ni dependencias.

## Archivos de esta actividad

Código:
- frontend/src/features/admin/components/EpisodeUploadModal.tsx
- frontend/src/features/admin/components/VideoInformationTab.tsx
- frontend/src/features/admin/components/VideoEditTabs.tsx
- frontend/src/features/admin/api/seriesWorkspaceApi.ts
- frontend/src/shared/components/TranslationEditor.tsx (ayuda opcional configurable)
- frontend/src/i18n/messages/videoEdit.ts

Pruebas:
- frontend/src/features/admin/__tests__/episodeTranslationsApi.test.ts (nuevo)
- frontend/e2e/video-upload-unified.spec.ts (nuevo)
- frontend/e2e/video-editor-fixture.ts
- frontend/e2e/video-editor-redesign.spec.ts
- frontend/e2e/series-workspace-fixture.ts
- frontend/e2e/series-workspace.spec.ts

Documentación:
- docs/testing/video-upload-unified.md (nuevo)
- docs/testing/video-editor.md
- docs/testing/video-editor-redesign.md

## Validación

- ESLint y build: correctos.
- Tipos E2E: correctos.
- Suite frontend: 309 pruebas correctas y 1 integración de autenticación real opcional omitida.
- Contrato multilingüe de videos: 7 pruebas nuevas.
- Navegador Chromium: 23 casos únicos correctos (7 nuevos de subida unificada, 5 de workspace, 9 de rediseño de edición y 2 de reproductor/segmentos ES/EN).
- Casos nuevos: subida bilingüe, restricciones previas a procesar, bloqueo de navegación por teclado hacia pestañas deshabilitadas, desbloqueo tras ready, conservación de borradores, escritura de un solo idioma, protección del catálogo ante fallo de lectura, subida parcial con reutilización del ID y confirmación de descarte.
- Revisión visual: subida en 390 y 1366 píxeles; el conjunto de regresión de edición también cubre 320 y 768.
- Capturas locales ignoradas por Git: frontend/test-results/video-upload-es.png y video-upload-en.png.
- Permanece el aviso previo del tamaño del chunk HLS cargado de forma diferida.

Las pruebas del flujo usan fixtures de API y archivos sintéticos, con FormData real y respuestas interceptadas; no suben contenido a Symfony/MySQL reales. La prueba de readiness simula el cambio de estado que devuelve el backend. No se ha ejecutado Opera específicamente.

Para repetir desde frontend:

~~~bash
npm run test:run
npm run lint
npm run build
npm run test:e2e:typecheck
npx playwright test e2e/video-upload-unified.spec.ts e2e/series-workspace.spec.ts e2e/video-editor-redesign.spec.ts e2e/video-editor.spec.ts
~~~

## Límites conservados

- La subida de nuevas pistas de audio y su eliminación siguen sin endpoint disponible, por lo que sus controles permanecen bloqueados incluso con el video listo. Se conserva la edición admitida de metadatos de pistas.
- El estado de disponibilidad usa playbackReady real; no se inventa progreso de conversión.
- Si se pierde la respuesta del POST antes de confirmar el ID, no existe idempotencia de creación en el contrato actual. Conviene comprobar la lista antes de repetir una creación cuyo resultado no pudo confirmarse.
