# Traducciones de series

Fecha: 19 de octubre de 2026.

La creación y edición de series ahora reutilizan TranslationEditor, igual que temporadas y videos. Esta actividad funcional sustituye la limitación de idioma único documentada en el rediseño visual previo.

## Uso

- Las pestañas se generan desde supportedLocales: español e inglés actualmente.
- Cada idioma mantiene su título y descripción al cambiar de pestaña.
- Se exige al menos un título al crear. El título debe tener entre 3 y 255 caracteres; la descripción admite hasta 2000.
- Los idiomas vacíos se omiten. Una descripción sin título o vaciar un título existente bloquea el guardado.
- Los indicadores reflejan completo, incompleto y vacío; en series un título de menos de 3 caracteres sigue incompleto.
- Se mantiene el idioma de contenido resuelto como pestaña inicial al editar. Si el idioma solicitado recibe respaldo español, el texto se carga en Español; Inglés permanece vacío.
- Al guardar correctamente se actualiza la base local para enviar únicamente cambios posteriores.
- Póster, clasificación, publicación, etiquetas y administración de temporadas conservan sus flujos.
- No se modifican las preferencias de la cuenta ni el idioma de audio o subtítulos.

## Integración con Symfony

No se cambiaron backend, rutas, DTOs, entidades ni dependencias.

loadSeriesEditor consulta GET /api/series/{id}?locale=... una vez por idioma configurado. Solo incorpora una traducción editable si resolvedLocale coincide exactamente con el idioma solicitado. Cualquier fallo de idioma bloquea la carga del formulario y ofrece el reintento existente; no se permite guardar sobre una carga parcial.

Los metadatos y etiquetas se toman de la representación solicitada inicialmente; las etiquetas siguen normalizándose a códigos estables con listTagOptions.

POST /api/series:
- Envía translations con los idiomas completados.
- Conserva title directo porque CreateSeriesDTO lo exige.
- El locale de la solicitud coincide con el idioma primario del título: el idioma de contenido si tiene borrador válido; si no, el primer idioma completado.
- Crear solo inglés desde una interfaz española envía locale=en y únicamente la traducción inglesa, sin inventar un título español.

PATCH /api/series/{id}:
- Envía únicamente las traducciones nuevas o modificadas.
- Omite title y description directos al usar translations, evitando una escritura accidental en el idioma del query.
- Symfony hace upsert y conserva las traducciones omitidas, los idiomas no configurados y los slugs existentes.
- Las etiquetas no editadas continúan omitidas. El póster sigue usando su endpoint multipart.
- El consumidor legado sin translations conserva el formato anterior.

Si falla la subida del póster después del guardado de metadatos, se retienen los borradores y el ID confirmado; reintentar no crea otra serie.

## Componentes y archivos

Modificados:
- frontend/src/features/admin/components/SeriesEditorForm.tsx: borradores, validación por idioma y comparación contra el último guardado correcto; integra el componente compartido.
- frontend/src/features/admin/api/seriesEditorApi.ts: lectura por idioma, protección contra fallback y payload multilingüe.
- frontend/src/shared/components/TranslationEditor.tsx: mínimo configurable, errores accesibles y nivel de encabezado opcional. Temporadas/videos conservan sus valores por defecto.
- frontend/src/i18n/messages/seriesVisual.ts: ayuda y errores ES/EN.
- frontend/e2e/series-workspace-fixture.ts: fixture de representación localizada y fusión de traducciones.
- frontend/e2e/series-editor-visual.spec.ts: expectativas del nuevo payload de traducciones.

Nuevos:
- frontend/src/features/admin/__tests__/seriesTranslationsApi.test.ts
- frontend/e2e/series-translations.spec.ts
- docs/testing/series-translations.md

La página, el guardado de portada y los servicios de temporadas/videos no necesitaron cambios para esta integración.

## Validación

- ESLint, compilación y tipos E2E correctos.
- Suite frontend: 319 pruebas correctas y 1 integración opcional de autenticación real omitida.
- 10 pruebas nuevas del contrato API.
- 7 casos nuevos de navegador: creación bilingüe ES/EN, solo inglés sin falso español, modificación por idioma preservando otro no configurado, validaciones, fallo de lectura con reintento y fallo de póster conservando ambos borradores.
- 37 casos únicos de navegador correctos en esta actividad: 18 regresiones de series/workspace, 7 casos nuevos de traducciones, 5 de temporadas y 7 de subida/edición unificada de video.
- Revisión visual de captura de escritorio y comprobaciones responsivas existentes de 320, 390, 768 y 1366 píxeles.
- Permanece el aviso previo del tamaño del chunk HLS cargado de forma diferida.

Los casos usan respuestas de API interceptadas y archivos sintéticos. No se crearon registros ni archivos en Symfony/MySQL reales. No se comprobó Opera específicamente.

Capturas locales ignoradas por Git: frontend/test-results/series-translations-es.png y series-translations-en.png.

Comandos desde frontend:

~~~bash
npm run lint
npm run build
npm run test:run
npm run test:e2e:typecheck
npx playwright test e2e/series-translations.spec.ts e2e/series-editor.spec.ts e2e/series-editor-visual.spec.ts e2e/series-workspace.spec.ts e2e/season-editor.spec.ts e2e/video-upload-unified.spec.ts
~~~

## Límites

No se implementa eliminación de traducciones porque este flujo no dispone de esa operación. Los idiomas todavía no configurados se conservan en Symfony y no son editables en las pestañas actuales.

La creación no dispone de idempotencia si se pierde la respuesta antes de confirmar un ID. El reintento del póster sí reutiliza el ID ya confirmado.
