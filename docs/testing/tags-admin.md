# Administrador de etiquetas

Ruta: /admin/tags, disponible desde Contenido > Etiquetas para ROLE_ADMIN y ROLE_SUPER_USER. ROLE_USER no puede acceder.

## Funcionalidad
- Estadísticas globales: total, con traducción inglesa y sin traducción inglesa.
- Búsqueda por nombres, código y slugs; filtros de traducción, ordenamiento y paginación.
- Lista y editor adaptables a escritorio y móvil. Selección, creación, edición, vista previa y eliminación con confirmación.
- Traducciones de nombre mediante el TranslationEditor compartido en modo sin descripción; límite real del contrato: 100 caracteres.
- Confirmación al descartar cambios. Errores de guardado conservan el formulario.
- Si el guardado termina y falla la recarga del catálogo, reintentar recupera los datos sin repetir la creación.
- Iconos SVG y colores deterministas mediante getTagAppearance, usando el código estable del servidor. No se guardan colores ni iconos.

## Contrato utilizado
GET /api/tags?locale=es&page=1&limit=100&sort=name&order=ASC (también para los demás idiomas configurados).
POST /api/tags?locale=idioma: name principal y translations.
PATCH /api/tags/{id}?locale=idioma: únicamente translations modificadas.
DELETE /api/tags/{id}: eliminación confirmada.

No se modificaron Symfony, el esquema ni las dependencias. El código estable y los slugs localizados son generados por Symfony: React los muestra de solo lectura y no los genera ni envía. Un nombre devuelto por fallback no se contabiliza como traducción existente.

El catálogo se carga completo, recorriendo todas las páginas de cada idioma configurado y validando totales, identidades y códigos. Los contadores y filtros operan sobre ese catálogo completo. Los parámetros q/filter/sort/page de la pantalla son estado de navegación local, no parámetros nuevos del servidor.

## Reutilización y archivos
Nuevos:
- frontend/src/features/admin/pages/AdminTagsPage.tsx
- frontend/src/features/admin/components/TagEditor.tsx
- frontend/src/features/admin/components/TagBadge.tsx
- frontend/src/features/admin/api/tagsAdminApi.ts
- frontend/src/features/admin/utils/tagAppearance.ts
- frontend/src/i18n/messages/tags.ts
- frontend/src/features/admin/__tests__/tagsAdminApi.test.ts
- frontend/src/features/admin/__tests__/paginationReuse.test.tsx
- frontend/e2e/tags-fixture.ts
- frontend/e2e/tags-admin.spec.ts

Adaptados:
- AppRoutes: ruta protegida y carga diferida del módulo.
- AdminNavigation: acceso a Etiquetas.
- SeriesPagination: destino y etiqueta accesible configurables; conserva su destino anterior por defecto.
- TranslationEditor: opción para ocultar descripción; conserva el comportamiento anterior.
- Mensajes administrativos: incorporación de español e inglés.

El selector de etiquetas de series conserva su implementación.

## Validación
- ESLint, build y comprobación TypeScript de e2e correctos.
- Suite unitaria: 341 pruebas correctas; 1 integración opcional contra autenticación real omitida.
- 22 nuevas pruebas unitarias: API, catálogo completo, fallback, operaciones, apariencia y reutilización de paginación.
- 12 pruebas nuevas de navegador correctas: CRUD, errores, confirmaciones, permisos, recuperación y tamaños 320, 390, 768 y 1366.
- 21 pruebas existentes de navegador correctas: temporadas, traducciones de series, espacio de trabajo de series y selector de etiquetas.
- Regresión de borrado rápido de búsqueda seguido de filtro: corregida y verificada en cinco repeticiones.
- Pruebas de navegador con API simulada; no crean ni eliminan registros reales.
- Validación de navegador en Chromium; Opera no fue verificado específicamente.

## Límites
La carga completa es adecuada para el catálogo actual; un catálogo muy grande requeriría plantear estadísticas y filtros globales en el servidor. No se añadieron endpoints para ello.
La eliminación respeta la respuesta y restricciones existentes del servidor; el cliente no altera relaciones.
Las traducciones fuera de los idiomas configurados se conservan por omisión. No se implementa borrado de traducciones existentes.
Si una creación pierde su respuesta antes de recibir el identificador, el contrato actual no ofrece una clave de idempotencia.
El módulo tiene carga diferida (aproximadamente 19 kB antes de gzip). El build conserva el aviso existente de tamaño del reproductor HLS.
