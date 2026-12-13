# Rediseño de formularios de temporadas

Fecha: 19 de octubre de 2026.

## Alcance

Creación y edición de temporadas en el panel de series. Referencia visual: modal «Nueva temporada en Streamix». Dos columnas en escritorio (información a la izquierda, portada a la derecha) y una columna en móvil/tablet. Encabezado y acciones fijos, desplazamiento central. Tema azul marino con acentos cian, iconos SVG y ninguna dependencia nueva.

No se modificaron endpoints, entidades, migraciones ni formularios de información de series o de videos. El único ajuste en la página de series pasa su título y póster al encabezado del modal.

## Componentes y reutilización

- Nuevo \`src/shared/components/TranslationEditor.tsx\`: borradores controlados por idioma, etiquetas/límites configurables, pestañas con teclado (flechas, Inicio y Fin), indicadores accesibles y contadores. Se puede reutilizar para nombre/título y descripción de otros contenidos.
- Nuevo \`src/features/admin/components/SeasonIcon.tsx\`: iconos SVG ligeros.
- \`SeasonEditorModal\` compone número con controles −/+, traducciones, portada y publicación; confirma el descarte y conserva los datos ante errores.
- \`ContentModal\` mantiene su comportamiento previo y admite encabezado con imagen y tamaño específico de temporadas.
- \`PosterUploadField\` conserva la validación, selección nativa, drag-and-drop, creación/liberación de object URLs y comportamiento de series. Sus opciones de temporada añaden portada 2:3, número superpuesto y acciones cambiar/eliminar.
- Se reutilizan Button, I18nProvider/useI18n, AuthProvider/privateRequest, ApiError y las notificaciones existentes del panel.

## Contrato y traducciones

Se revisaron SeasonsController, CreateSeasonsDTO, UpdateSeasonsDTO, SeasonResponseTransformer y ContentTranslationService/SeasonTranslationService.

- Número entero entre 1 y 999; nombre no vacío de hasta 120 caracteres; descripción de hasta 2000 caracteres. Se conservan los límites reales, aunque la imagen muestre otros.
- \`GET /api/seasons/{id}?locale=es|en\` devuelve una representación localizada, **no** una lista cruda de traducciones.
- Se consulta una vez cada idioma configurado al abrir una temporada existente. Solo se carga su texto si \`resolvedLocale\` coincide exactamente con el idioma solicitado. Un texto obtenido por fallback nunca se convierte en traducción del idioma ausente.
- Idiomas de pestañas derivados de \`supportedLocales\` en \`src/i18n/locales.ts\`, actualmente español e inglés. Ambas pestañas están disponibles desde el principio; no se muestra «Agregar idioma» porque no hay idiomas configurados adicionales por añadir.
- Cambiar de pestaña conserva los borradores de todos los idiomas.
- Completo = nombre válido no vacío (descripción opcional); incompleto = descripción sin nombre; vacío = ambos campos vacíos.
- Al crear se exige al menos un nombre. Los idiomas vacíos se omiten; una descripción sin nombre bloquea el envío y conserva su borrador.
- \`POST /api/seasons?locale=...\` y \`PATCH /api/seasons/{id}?locale=...\` reciben \`translations: [{locale,name,description}]\`.
- PATCH fusiona traducciones en Symfony. Se envían solo las nuevas o modificadas, conservando las no editadas y las de idiomas no configurados, incluidos sus slugs.
- No existe eliminación de traducciones en este flujo. Vaciar el nombre de una traducción existente bloquea el guardado; no se interpreta como borrarla.
- Si falla cargar cualquier idioma se bloquea el guardado para evitar ediciones sobre información incompleta.
- No se modifican las preferencias de idioma de la cuenta ni las de audio/subtítulos.

## Portada, publicación y guardado parcial

- JPEG/PNG/WebP, un archivo, no vacío, máximo 5 MiB; Symfony conserva sus validaciones adicionales de imagen.
- Vista previa local antes de guardar y portada existente al editar.
- Reemplazo: \`POST /api/seasons/{id}/poster\`, multipart con campo \`poster\`.
- Eliminación diferida: el botón únicamente cambia el borrador; al guardar se envía \`poster: null\` por PATCH. No se inventa un endpoint de borrado ni se elimina inmediatamente el archivo físico.
- Publicación usa el mismo booleano \`isPublished\`. Switch con input real, teclado y zona de clic del tamaño del control; visibilidad efectiva depende también de que la serie esté publicada.
- Duplicados detectados con las temporadas ya cargadas, excluyendo la actual. Symfony sigue resolviendo conflictos concurrentes con 409.
- Metadatos y portada son operaciones separadas. Si la temporada se crea y la portada falla, se conserva el ID: el reintento actualiza la misma temporada y vuelve a subir el archivo. Nunca repite POST de creación después de un éxito confirmado.
- La confirmación de descarte explica que una parte ya guardada no puede deshacerse. Un error de red sin respuesta durante la creación conserva la limitación del contrato actual: no hay clave de idempotencia; se recomienda comprobar la lista antes de reintentar si no pudo confirmarse el resultado.

## Archivos de esta actividad

Nuevos:

- frontend/src/shared/components/TranslationEditor.tsx
- frontend/src/features/admin/components/SeasonIcon.tsx
- frontend/src/i18n/messages/seasonEdit.ts
- frontend/src/features/admin/__tests__/SeasonEditorModal.test.tsx
- frontend/src/features/admin/__tests__/seasonWorkspaceApi.test.ts
- frontend/e2e/season-editor.spec.ts
- frontend/e2e/series-workspace-fixture.ts
- docs/testing/season-editor-redesign.md

Modificados (algunos ya eran archivos locales nuevos de actividades previas):

- frontend/src/features/admin/components/SeasonEditorModal.tsx
- frontend/src/features/admin/components/ContentModal.tsx
- frontend/src/features/admin/components/PosterUploadField.tsx
- frontend/src/features/admin/components/SeriesSeasonsPanel.tsx
- frontend/src/features/admin/pages/AdminSeriesEditorPage.tsx
- frontend/src/features/admin/api/seriesWorkspaceApi.ts
- frontend/src/i18n/messages/admin.ts
- frontend/e2e/series-workspace.spec.ts

## Validaciones ejecutadas

- \`npm run lint\`: correcto.
- \`npm run build\`: correcto. Permanece el aviso de tamaño del chunk HLS, que se carga de forma diferida; no se añadieron dependencias.
- \`npm run test:e2e:typecheck\`: correcto.
- \`npm run test:run\`: **302 correctas, 1 omitida** (integración de autenticación real opcional, sin habilitar).
- Pruebas nuevas: 13 casos del formulario y 8 del contrato de API.
- Navegador Chromium: 5 casos nuevos de temporadas, 5 de workspace, 9 de regresión del modal de video y 2 de selección/drag-and-drop de pósteres, **21 casos únicos correctos** tras corregir el área interactiva del switch.
- Revisión visual de capturas en 390 y 1366; comprobaciones automatizadas también en 320 y 768, sin desbordamiento horizontal y con acciones visibles.
- Aplicación de desarrollo habitual \`http://localhost:5173/login\`: HTTP 200, formulario visible, sin errores de JavaScript.
- \`git diff --check\`: correcto.

Comandos para repetir desde frontend:

~~~bash
npm run test:run -- src/features/admin/__tests__/SeasonEditorModal.test.tsx src/features/admin/__tests__/seasonWorkspaceApi.test.ts src/features/admin/__tests__/PosterUploadField.test.tsx
npm run test:e2e:typecheck
npx playwright test e2e/season-editor.spec.ts e2e/series-workspace.spec.ts e2e/video-editor-redesign.spec.ts e2e/poster-drop.spec.ts
npm run lint
npm run build
~~~

Los casos de navegador interceptan la API con fixtures que reproducen el contrato localizado, fallback y fusión de traducciones. No se crearon temporadas ni se subieron archivos a la base real durante esta actividad. La carga de portada usa FormData real dentro de la prueba, con respuesta del servidor simulada. No se verificó Opera específicamente.

Capturas locales (ignoradas por Git): \`frontend/test-results/season-editor-{320,390,768,1366}.png\`.
