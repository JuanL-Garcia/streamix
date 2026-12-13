# Rediseño visual de creación y edición de series

Fecha: 19 de octubre de 2026.

Actualización posterior: series ya incorpora traducciones por idioma; ver [series-translations.md](series-translations.md). La limitación de idioma único que se describe aquí corresponde únicamente al alcance del rediseño visual original.

## Alcance y resultado

Actualización exclusivamente visual según «Panel Neon para Crear una Serie.png». Se conserva el estado, los hooks, las funciones de guardado, las validaciones, el idioma de contenido resuelto, los servicios y los contratos existentes.

Distribución:
- Escritorio: dos columnas aproximadamente 53,5/46,5, equivalente a la proporción recomendada, adaptada al ancho disponible.
- Izquierda: información de título/descripción e idioma actual; clasificación y etiquetas; publicación.
- Derecha: póster con vista previa 2:3 y área de carga, temporadas y episodios.
- Barra de guardado de ancho completo al final.
- Móvil/tablet con espacio insuficiente: información, clasificación/etiquetas, publicación, póster, temporadas/episodios y acciones.
- Se conservan el sidebar, buscador superior, menú de cuenta, breadcrumb y navegación.

Se utilizan los tokens existentes y las tarjetas azul oscuro con bordes discretos y acentos cian. No se modifica el tema global.

## Reutilización

- PosterUploadField conserva validación, formato/tamaño permitido, selección nativa, drag-and-drop, object URLs, errores y callbacks. Solo recibe una opción de presentación seriesLayout para separar visualmente vista previa y área de carga.
- TagMultiSelect se reutiliza sin modificaciones, con búsqueda, selección múltiple y chips eliminables.
- SeasonIcon y VideoEditIcon se reutilizan sin nuevos componentes de iconos.
- SeriesSeasonsPanel conserva sus hooks, consultas, selección, estados, acciones y modales; cambia únicamente sus contenedores, encabezados e ilustraciones vacías.
- Button, useI18n y el mecanismo actual de mensajes mantienen su funcionamiento.
- No se crearon componentes React adicionales ni se instalaron dependencias.

El formulario nativo se presenta mediante CSS display: contents sobre la cuadrícula de la página. Los controles y el botón de guardar permanecen dentro del mismo form; los paneles de temporadas y sus modales son hermanos, evitando formularios anidados.

## Diferencias intencionadas respecto a la imagen

La referencia es visual, no una autorización para añadir comportamiento:

1. Series actualmente mantiene un único título y descripción por formulario y usa contentLocale resuelto por Symfony. No existe aquí la edición simultánea de borradores multilingües que tienen los modales de temporadas/videos. Se estiliza el idioma actual, sin botones de idiomas ficticios, sin «Agregar idioma» y sin cambiar recuperación o persistencia de traducciones.
2. No existe indicador de cambios pendientes en esta pantalla: se omite, sin simularlo.
3. El formulario actual solo tiene acción Guardar/Crear; se conserva el enlace superior de regreso. No se añade un nuevo handler Cancelar.
4. La portada de series admite selección/reemplazo, pero no tiene acción de eliminación en su formulario. No se muestra un botón Eliminar ficticio.
5. Se conserva el máximo de 255 caracteres del título, el mínimo de 3 y los 2000 de la descripción. No se adoptan los 200 caracteres del título que muestra la referencia.
6. El póster de ejemplo no se incorpora como dato. Se muestra el real/seleccionado o un placeholder.
7. Sidebar y barra superior mantienen su tamaño y distribución actuales; por ello el área principal comienza más abajo que en la imagen.

## Archivos

Modificados:
- frontend/src/features/admin/components/SeriesEditorForm.tsx
- frontend/src/features/admin/pages/AdminSeriesEditorPage.tsx
- frontend/src/features/admin/components/PosterUploadField.tsx
- frontend/src/features/admin/components/SeriesSeasonsPanel.tsx
- frontend/src/i18n/messages/admin.ts

Nuevos:
- frontend/src/i18n/messages/seriesVisual.ts
- frontend/e2e/series-editor-visual.spec.ts
- docs/testing/series-editor-visual.md

No se modificaron servicios API, backend, DTOs, entidades, rutas ni reglas de negocio. Las interfaces funcionales mantienen sus campos; la única opción de props añadida controla presentación del póster.

## Accesibilidad

Labels, controles nativos, errores, disabled y focus siguen presentes. El switch conserva el mismo input y onChange, con área visible de interacción ampliada al tamaño de la pista. No se simula una tablist con idiomas no implementados.

Una regresión detectó que nombrar la nueva sección del póster igual que el input creaba una coincidencia duplicada de etiquetas. Se corrigió el contenedor en la implementación; no se alteró el selector ni la prueba existente para ocultarlo.

## Validación ejecutada

- npm run lint: correcto.
- npm run build: correcto; permanece el aviso previo del chunk HLS cargado de forma diferida.
- npm run test:e2e:typecheck: correcto.
- npm run test:run -- src/features/admin/__tests__: 98 pruebas correctas, 9 archivos.
- Chromium: 25 casos únicos correctos tras la corrección de accesibilidad:
  - 10 nuevos: creación/edición en 320, 390, 768 y 1366; validación, edad, etiquetas, publicación/despublicación y guardado en ES/EN.
  - 3 existentes del editor de series: creación con portada y reintento sin duplicar ES/EN; edición de traducción resuelta sin alterar póster/etiquetas.
  - 5 existentes del workspace: selección/eliminación de etiquetas, escritura de campos de temporada, flujos serie-temporada-video ES/EN y catálogo de etiquetas grande.
  - 2 existentes del drag-and-drop de pósteres.
  - 5 existentes del modal de temporadas y su distribución.
- Revisión visual de capturas de creación en 390 y 1366 píxeles; comprobación automatizada del resto de tamaños y modo edición.
- Las pruebas de regresión existentes permanecen intactas para esta actividad.

Los flujos de navegador interceptan API con fixtures. No se crean series, temporadas o archivos en la base de datos real para validar este rediseño. No se ejecutó Opera específicamente.

Capturas ignoradas por Git: frontend/test-results/series-visual-{new,edit}-{320,390,768,1366}.png.

Comandos desde frontend:

~~~bash
npm run lint
npm run build
npm run test:e2e:typecheck
npm run test:run -- src/features/admin/__tests__
npx playwright test e2e/series-editor-visual.spec.ts e2e/series-editor.spec.ts e2e/series-workspace.spec.ts e2e/poster-drop.spec.ts e2e/season-editor.spec.ts
~~~
