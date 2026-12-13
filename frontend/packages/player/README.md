# Player · controles HTML básicos

Componente HTML reutilizable con controles nativos, sin dependencias de la API, autenticación, rutas o preferencias de Streamix.

`src/HtmlVideoPlayer.tsx` acepta las propiedades y la referencia de un elemento `<video>` de React. El contenedor anfitrión define el tamaño. El CSS conserva la proporción del video sin recortarlo.

Streamix usa `/watch/:videoId` para la reproducción a tamaño de ventana. Los botones de la serie navegan allí; `?restart=1` conserva la acción de ver desde el inicio. El adaptador existente `CatalogPlayer` conecta la fuente HLS autenticada, las preferencias y el progreso con este elemento HTML. HLS y la API permanecen fuera del componente reutilizable.

La página usa ahora `src/PlayerControls.tsx` y `src/PlayerControls.css`: un contenedor inferior con un único botón de play/pausa y SVG. Recibe el estado y las acciones desde el anfitrión, sin acceso a la API. WatchPage oculta los controles nativos; el componente HTML básico conserva la opción de usarlos. La confirmación de salida con Esc y los demás controles siguen pendientes.
