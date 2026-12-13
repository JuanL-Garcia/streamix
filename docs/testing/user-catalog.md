# Catálogo del usuario y visibilidad NC-17

## Pantallas

El inicio `/` de ROLE_USER usa un encabezado con el buscador reutilizado de administración, cuenta desplegable y una barra lateral con Inicio, Nuevos lanzamientos y los géneros acordados. La navegación se convierte en un panel modal en móvil. Conserva la identidad Streamix y traducciones es/en.

El inicio muestra solo un banner de hasta tres series y Continuar viendo. No incluye Tendencias, Mi lista ni categorías inventadas. Si no hay publicaciones o progreso, muestra estados vacíos. Las portadas vienen del contenido existente; el banner usa la misma portada con recorte panorámico y degradado. No se añadió un nuevo campo de imagen horizontal.

Nuevos lanzamientos, búsqueda y géneros muestran una cuadrícula paginada. Se reutilizan SeriesSearch, TagMultiSelect y la normalización de consulta administrativa para texto, clasificación, múltiples tags con all/any, orden, dirección y tamaño de página. La búsqueda coincide con título, descripción o slug en las traducciones, igual que en administración. El usuario no puede activar el filtro de borradores.

Ver serie abre la pantalla independiente `/series/:seriesId` con temporadas y episodios publicados; ver `series-detail.md`. Continuar viendo abre el episodio seleccionado. El reproductor HLS autentica exclusivamente rutas de media del mismo origen, aplica los idiomas de cuenta disponibles, reanuda desde el progreso y guarda cada 10 segundos, en pausa, al terminar y al salir. Informa fallos de reproducción/guardado. No implementa todavía el diseño completo de un reproductor independiente ni HLS nativo.

## API y publicaciones

`GET /api/me/catalog` requiere sesión y devuelve `featured`, `continueWatching`, `data`, `pagination` y `adultContentEnabled`, con caché desactivada. Usa la cuenta autenticada para el progreso y para +18; no confía en un identificador de usuario ni en un parámetro de visibilidad del cliente.

La recencia es `GREATEST(series.updated_at, MAX(season.updated_at de temporadas publicadas))`, con desempate por ID. Solo se incluyen series publicadas, una sola vez. Las temporadas no publicadas no alteran el orden. Editar cualquier dato puede promover una publicación, conforme al criterio acordado; no se añadió un historial de publicación.

Los géneros se resuelven contra los tags agregados existentes mediante código, nombre o slug es/en. Anime se resuelve como Anime, no como Animación. +18 se deriva exclusivamente de clasificación 18 / NC-17. No se crean ni reasignan tags automáticamente.

Continuar viendo incluye progreso propio, iniciado y no completado, en serie y temporada publicadas y con fuente actual lista para reproducir. Omite NC-17 si la preferencia está apagada. Mantiene una entrada por episodio y hasta 20 entradas recientes.

## Preferencia y restricción

La migración `Version20261028000000` agrega `user.adult_content_enabled`, no nulo y falso por defecto. Se aplicó en las bases locales de desarrollo y pruebas; otros despliegues deben ejecutar sus migraciones habituales.

GET `/api/me` expone `preferences.adultContentEnabled`. PATCH `/api/me/preferences` acepta exclusivamente booleano para ese campo. Administrar cuenta lo guarda de forma independiente de audio, subtítulos e idioma de interfaz y sincroniza el estado autenticado.

Al desactivarlo se ocultan la navegación +18 y los resultados NC-17 en banner, búsqueda, géneros, lanzamientos y progreso. Los endpoints existentes de series, temporadas, episodios, sesiones/progreso de reproducción y entrega de media/HLS aplican también la restricción y responden 404 al acceso de usuarios sin habilitación. La administración conserva su acceso a metadatos y media; el endpoint del catálogo personal respeta la preferencia aun para administradores.

## Evidencia y límites

- `symfony/tests/Api/UserCatalogTest.php`: integración con cuentas y contenido temporales en base `_test`; recencia, borradores, aislamiento de progreso, búsqueda, género, clasificación, preferencia persistente, acceso directo y excepción administrativa.
- Regresiones PHP: AccountTest, SeasonIntegrityTest y VideosControllerTest (8 pruebas / 372 comprobaciones).
- Playwright `frontend/e2e/user-catalog.spec.ts`: escritorio 1440, móvil 390, banner, progreso visible, detalle, navegación, filtros, preferencia desde cuenta y reintento de errores. API e ilustraciones de prueba simuladas; sin títulos de demostración incorporados al producto.
- Vitest: regresiones de rutas protegidas, preferencias, renovación, cuenta, cliente auth y solicitudes privadas; CatalogPlayer.test.tsx comprueba reanudación, idiomas, guardado, restricción de destino de Bearer y limpieza.
- Compilación, ESLint, tipos E2E, contenedor de servicios y sintaxis de rutas comprobados.

La integración prueba datos y permisos contra Symfony. Las pruebas de navegador y reproductor usan respuestas/pistas simuladas; no sustituyen una reproducción completa con archivos reales ni una revisión en Smart TV. El backend conserva su mecanismo existente de progreso y sesiones; la pantalla no agrega coordinación visual entre dispositivos.


## Carrusel y catálogo en el inicio

El inicio muestra el listado paginado de contenido debajo de Personalizar búsqueda, reutilizando las mismas tarjetas y filtros de los resultados de búsqueda. Cambiar únicamente la página conserva el banner y Continuar viendo.

Continuar viendo oculta la barra de desplazamiento y muestra flechas cuando hay contenido fuera del área visible. Las flechas avanzan una tarjeta; desde el último extremo se vuelve al primero y desde el primero al último. Se conserva el desplazamiento táctil y se respeta la preferencia de movimiento reducido.

El endpoint del catálogo exige una serie publicada con al menos una temporada publicada y aplica la preferencia de contenido NC-17 tanto a los resultados como al banner y a Continuar viendo. El acceso administrativo mantiene sus reglas independientes.

Validación: las pruebas de HomePage cubren el catálogo inicial, su posición después de los filtros, la paginación sin ocultar el encabezado y la búsqueda inglesa. La regresión de UserCatalogTest agrega el caso de serie publicada sin temporadas publicadas; se ejecutó en el Compose aislado con 48 aserciones correctas. Las comprobaciones de navegador verificaron el retorno en ambas direcciones, la barra oculta, la paginación y la ausencia de desbordamiento horizontal en escritorio y móvil.
