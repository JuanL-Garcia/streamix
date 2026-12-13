# Rediseño del editor de episodios

Fecha: 19 de octubre de 2026.

## Alcance y análisis previo

Se conservaron la subida inicial y el guardado de `EpisodeUploadModal`, los servicios `saveEpisode` y `uploadEpisodeSource`, el reproductor `AdminVideoPreview` con hls.js, la validación `markersValid`, los botones compartidos, el modal nativo accesible y el sistema de traducciones. No se modificaron Symfony, contratos, entidades, base de datos ni dependencias.

La imagen proporcionada se usó como referencia de distribución y estilo, adaptando los campos al modelo real. Se reutilizan los tokens azul oscuro/neón del proyecto sin estilos globales nuevos.

## Interfaz

- Encabezado con miniatura o placeholder, nombre de serie, temporada y episodio.
- Pestañas Información, Segmentos, Audio y Subtítulos; selección por clic, flechas, Inicio y Fin.
- Encabezado, pestañas y pie visibles; un único cuerpo central desplazable. En móvil las columnas se apilan.
- Información conserva título, descripción de texto plano hasta 2000 caracteres, número y duración editable. La duración se representa como HH:MM:SS y la API sigue recibiendo segundos enteros.
- La información adicional muestra únicamente el idioma de traducción, temporada y disponibilidad que realmente tenemos. No agrega edad ni etiquetas al episodio.
- Segmentos presenta el reproductor existente y tarjetas morada/naranja para intro y créditos. Conserva captura por segundos enteros, valida parejas, orden y límites; permite limpiar con null y reproducir únicamente el tramo configurado.
- La barra de segmentos es informativa y proporcional; no permite arrastrar y no altera los controles internos del reproductor.
- El reproductor se carga al visitar Segmentos, se pausa al salir de esa pestaña y se destruye al cerrar. No guarda progreso ni crea sesiones de reproducción.
- Los cambios locales sobreviven al cambio de pestaña. Cancelar, Escape y cierre solicitan confirmación si hay cambios locales. Los errores conservan los datos.
- El listado de episodios permanece montado durante su actualización para que el botón de origen conserve el foco al cerrar.

## Contratos reales de pistas

La fuente activa reproducible se obtiene mediante `GET /api/media/videos/{videoPublicId}`. Si todavía no está disponible, se informa y permite reintentar, sin inventar un ID de fuente.

Rutas existentes reutilizadas:

- `GET /api/video-sources/{sourcePublicId}/tracks`
- `PATCH /api/video-sources/{sourcePublicId}/tracks/{trackId}`
- `POST /api/video-sources/{sourcePublicId}/subtitles`

La edición admite exclusivamente locale, label, isDefault e isForced. El idioma admite códigos válidos independientes de los idiomas de interfaz. El nombre es obligatorio según el contrato y admite hasta 120 caracteres. isForced solo se ofrece para subtítulos.

Los subtítulos se suben mediante multipart real: SRT/VTT, UTF-8, sin caracteres nulos y hasta 5 MiB. El formulario exige idioma, nombre y archivo. La zona de carga permite explorar y arrastrar archivos. Los estados se vuelven a consultar cada cinco segundos mientras existen pistas pendientes y la pestaña del navegador está visible; no hay porcentajes simulados.

Las operaciones de pistas tienen guardado independiente e inmediato, identificado explícitamente. Guardar el video no aplica los formularios de pistas pendientes ni permite descartarlos inadvertidamente. Cancelar el editor no revierte operaciones que ya se guardaron. Ante un fallo de red ambiguo, se recomienda verificar la lista antes de reenviar una carga.

La vista previa de una pista de subtítulos lista reutiliza el mismo reproductor, abre Segmentos y selecciona el ID real mediante su URL en el manifiesto. Se espera la publicación de las pistas HLS; no se depende únicamente del primer evento de manifiesto. Las peticiones siguen autorizadas con Bearer y restringidas al mismo origen.

## Límites de la API conservados

- No existe subida de audio externo ni eliminación individual de pistas. Los controles se muestran deshabilitados con explicación.
- No se inventan nombres de archivo, canales, bitrate o porcentaje: el contrato administrativo no devuelve todos esos datos.
- La vista previa solo está disponible para una fuente procesada y pistas de subtítulos listas; la compatibilidad de reproducción sigue siendo la de hls.js/MediaSource ya utilizada.
- No se cambian las preferencias de audio/subtítulos de la cuenta ni el progreso del usuario.

## Archivos

Modificados:
- `frontend/src/features/admin/components/EpisodeUploadModal.tsx`
- `frontend/src/features/admin/components/ContentModal.tsx`
- `frontend/src/features/admin/components/AdminVideoPreview.tsx`
- `frontend/src/features/admin/components/SeriesSeasonsPanel.tsx`
- `frontend/src/features/admin/pages/AdminSeriesEditorPage.tsx`
- `frontend/src/i18n/messages/admin.ts`
- `frontend/e2e/video-editor.spec.ts`

Creados:
- `frontend/src/features/admin/components/VideoEditTabs.tsx`
- `frontend/src/features/admin/components/VideoEditIcon.tsx`
- `frontend/src/features/admin/components/VideoInformationTab.tsx`
- `frontend/src/features/admin/components/VideoSegmentsTab.tsx`
- `frontend/src/features/admin/components/VideoTimeInput.tsx`
- `frontend/src/features/admin/components/videoTime.ts`
- `frontend/src/features/admin/components/VideoTracksTab.tsx`
- `frontend/src/features/admin/components/SubtitleUploadArea.tsx`
- `frontend/src/features/admin/api/videoTracksApi.ts`
- `frontend/src/features/admin/hooks/useVideoTracks.ts`
- `frontend/src/i18n/messages/videoEdit.ts`
- `frontend/src/features/admin/__tests__/videoTime.test.ts`
- `frontend/src/features/admin/__tests__/videoTracksApi.test.ts`
- `frontend/e2e/video-editor-fixture.ts`
- `frontend/e2e/video-editor-redesign.spec.ts`

## Pruebas reproducibles

```bash
cd frontend
npm run lint
npm run build
npm run test:run
npm run test:e2e:typecheck
npx playwright test e2e/video-editor.spec.ts e2e/video-editor-redesign.spec.ts e2e/series-workspace.spec.ts e2e/series-editor.spec.ts
```

La cobertura incluye apertura/cierre, foco, teclado, persistencia entre pestañas, edición y conversión a segundos, captura, validaciones, limpieza, reproducción acotada, errores de guardado, confirmación de descarte, pistas reales según los mocks del contrato, metadatos, multipart, drag-and-drop, errores y transición de procesamiento.

El clip HLS sintético se reproduce realmente en Chromium. La prueba de subtítulos confirma la carga del VTT y una pista visible con cues. No se usan servicios externos ni se altera la BD de desarrollo. Se comprueban 320, 768 y 1366 px y se conservan capturas en test-results (excluido de Git) para revisión visual.

## Resultado de esta implementación

- Lint, compilación y tipos E2E: correctos.
- Suite frontend: 281 pruebas correctas; una integración real de sesión optativa omitida por configuración.
- Navegador: 19 pruebas relacionadas correctas en Chromium.
- Revisadas las capturas de las cuatro pestañas y los tamaños 320, 768 y 1366 px.
- Las operaciones de pistas se validaron con mocks del contrato; no se subieron archivos a una cuenta real para estas pruebas.
- No se modificaron archivos del backend ni se añadieron dependencias.

## Actualización: subida unificada y traducciones

La subida inicial utiliza ahora el mismo modal. Información incorpora título y descripción por idioma; las funciones de reproducción, segmentos y pistas se habilitan al confirmar procesamiento. Contratos, validaciones y pruebas actualizadas en [video-upload-unified.md](video-upload-unified.md).
