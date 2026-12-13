# Ficha de pausa en teléfonos horizontales

Corregidos el título y la descripción recortados por los márgenes fijos de la ficha y la tipografía calculada solo con el ancho. En orientación horizontal con altura de hasta 540 px se reduce el espacio de controles sin cambiar el tamaño de sus botones y se compactan título, metadatos, tags y descripción. Hasta 360 px de altura la descripción conserva dos líneas visibles. El título puede ajustarse en varias líneas; en pantallas estrechas horizontales se oculta la leyenda inferior duplicada para conservar el espacio de los botones.

Archivos: frontend/packages/player/src/PauseInfoOverlay.css y PlayerControls.css. No cambia el temporizador de tres segundos ni el estado de reproducción.

Prueba de navegador: frontend/e2e/player-navigation.spec.ts, español e inglés. Rota la reproducción pausada por 915×412, 780×320, 640×300 y 412×915 con título largo y descripción extensa. Verifica límites de título/descripcion y separación del texto respecto a las barras de controles; luego comprueba navegación y pantalla completa. Usa API/media simulados en Chromium; no equivale a una validación física en el Motorola del usuario.

Comando: npx playwright test e2e/player-navigation.spec.ts
