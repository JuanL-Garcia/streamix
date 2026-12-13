# Pantalla independiente de serie

`/series/:seriesId` reemplaza el diálogo anterior y conserva CatalogLayout (encabezado, cuenta, búsqueda y navegación). No agrega campos ni imágenes: el fondo principal usa `series.poster`; las tarjetas y el bloque final usan `season.poster`.

- Título de serie dividido visualmente en blanco y azul, sin modificar el texto guardado; clasificación y conteos de contenido publicado.
- Tags como enlaces al catálogo con código canónico; búsqueda y filtros conservan la restricción +18.
- Descripciones de serie, temporada y episodio únicamente en el idioma solicitado. Si falta la traducción o está vacía no se presenta texto de otro idioma.
- La última actividad propia en episodios de temporadas publicadas determina la temporada seleccionada inicialmente y el botón Continuar viendo. Sin progreso iniciado, Ver serie apunta al primer episodio publicado con fuente lista.
- Tarjetas de temporadas con imagen propia, nombre y conteo; selección neón y resto atenuado. Se puede conservar una selección explícita con `?season=ID`.
- Episodios con número, thumbnail, duración, título, descripción, idiomas de audio y subtítulos de las pistas procesadas de la fuente actual. Se cargan 8 por petición; Ver más episodios agrega hasta 8 sin sustituir los anteriores.
- El menú de cada episodio iniciado/completado ofrece Ver desde el inicio. El reproductor descarta su posición anterior, coloca el tiempo en cero y guarda ese reinicio; el episodio conserva su estado iniciado. Se intenta iniciar reproducción al abrir desde los botones; si el navegador bloquea autoplay, siguen disponibles los controles.
- Acerca de esta temporada se muestra después de los episodios únicamente cuando existe descripción en el idioma exacto, sobre el poster de esa temporada.
- Solo dos tabs: Temporadas y Recomendaciones. El segundo muestra un aviso de pendiente, sin consultas ni contenido simulado. No hay Mi lista ni menú de opciones de serie.

## API

GET `/api/me/catalog/series/{id}?locale=es|en` devuelve serie, tags, temporadas publicadas con conteos, progreso más reciente propio y primer episodio reproducible.

GET `/api/me/catalog/series/{id}/seasons/{seasonId}/episodes?locale=es|en&page=N` devuelve página fija de 8, progreso propio y locales de pistas disponibles. Comprueba que la temporada pertenece a la serie y está publicada.

Ambos endpoints exigen autenticación, respetan la preferencia NC-17 y usan `Cache-Control: private, no-store`. Las entidades y datos administrativos no se modifican. Los títulos sin traducción de episodio o temporada usan una etiqueta numérica; las descripciones no tienen fallback.

## Validación

- `SeriesDetailTest.php`: integración Symfony con base `_test`, usuarios y contenido temporales. 42 comprobaciones sobre publicación, conteos, idioma exacto, dos páginas, progreso aislado por usuario, pistas, posters, temporada oculta, NC-17 y serie despublicada.
- `series-detail.spec.ts` y `user-catalog.spec.ts`: 7 recorridos Playwright, escritorio/móvil, página independiente, selección por progreso, carga 8+2, tags/búsqueda, menú de reinicio, tabs y ausencia de bloques sin descripción. Las capturas usan ilustraciones de prueba; el producto usa únicamente los posters guardados.
- `CatalogPlayer.test.tsx`: reanudación, selección de pistas, restricción de Bearer al origen propio, limpieza y reinicio persistente a cero.
- Regresiones de rutas protegidas y preferencia de interfaz, compilación, ESLint, tipos E2E y contenedor Symfony.

Las pruebas de reproducción usan HLS simulado; no equivalen a revisar reproducción completa con archivos reales. La disposición horizontal de posters se aprovecha tal como está; no se agregaron restricciones de proporción en administración.

## Reproducción en página dedicada

Los botones de reproducir de la serie y sus episodios ahora navegan a `/watch/:videoId`. Ver desde el inicio añade `?restart=1`. Se retiró el reproductor incrustado de esta pantalla.

WatchPage ocupa toda la ventana con controles HTML nativos. Reutiliza el adaptador existente de HLS autenticado, preferencias y guardado de progreso; el elemento visual proviene del componente independiente `packages/player/src/HtmlVideoPlayer.tsx`. La confirmación de salida con Esc y los controles personalizados siguen pendientes del siguiente paso.

Validación de este cambio: build y lint correctos, 3 pruebas del adaptador de reproducción y 3 recorridos Playwright del detalle en escritorio/móvil. Se verifican ruta de reinicio, elemento de video del tamaño del viewport, ausencia de encabezado/menú y regreso mediante historial. La reproducción HLS usa dobles de prueba; no se reprodujo una película real durante estas comprobaciones.
