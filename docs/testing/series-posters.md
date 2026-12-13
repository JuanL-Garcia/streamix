# Creación, edición y pósteres de series

La pantalla administrativa usa `/admin/series/new` y `/admin/series/{id}/edit`.
La edición carga `GET /api/series/{id}?locale=...` y conserva el idioma de la
traducción resuelta. Cambiar el idioma de la interfaz no cambia los textos que
se están editando. La descripción admite hasta 2,000 caracteres en ambos modos.
La pantalla se distribuye en dos columnas: información general (incluido el
póster y etiquetas) y temporadas/episodios. En tamaños menores se apilan.

El guardado envía POST para crear o PATCH para editar. Omite `poster` y envía
`tags` únicamente al crear o al cambiar explícitamente la selección. El catálogo
actual permite relacionar los slugs recibidos con los códigos canónicos sin
cambiar el contrato JSON de Symfony. Después,
si hay imagen seleccionada, envía multipart a `POST /api/series/{id}/poster`.
Si esa subida falla después de crear, conserva el ID y los datos del formulario
para reintentar con PATCH sin crear otra serie durante esa misma visita.
Los datos y la imagen se guardan en solicitudes separadas: un fallo del póster
no revierte los datos de la serie. Al crear correctamente, sustituye la URL por
la de edición y mantiene abierta la pantalla con una confirmación; no vuelve
al listado. El ID persistido habilita la creación de temporadas.
No hay garantía de idempotencia de creación
si el servidor confirma el POST pero su respuesta se pierde en la red.

El endpoint de póster permite ROLE_ADMIN y ROLE_SUPER_USER y valida imágenes
JPEG/PNG/WebP de hasta 5 MiB, 6,000 px por lado y 20 millones de píxeles.
Genera nombre aleatorio y extensión según MIME detectado; bloquea la fila de
la serie mientras actualiza su URL. Compensa fallos normales de persistencia
eliminando el archivo recién movido. Los archivos previos se conservan; su
limpieza automática y la recuperación tras una caída abrupta quedan pendientes.

Almacenamiento: `symfony/public/uploads/posters`, excluido de Git y compartido
entre PHP y Nginx por el montaje existente. Respaldar esta carpeta junto a la BD.
`APP_PUBLIC_URL` define el origen público de las imágenes. En producción debe
ser el dominio HTTPS del backend, accesible desde los dispositivos clientes.

El contenedor de este proyecto ejecuta PHP como `app` (UID 1000):

```bash
docker compose exec --user root php install -d -o app -g app -m 0755 /var/www/html/public/uploads/posters
docker compose exec nginx nginx -t
docker compose exec nginx nginx -s reload
```

La ubicación Nginx `/uploads/posters/` sirve únicamente nombres generados con
extensión jpg/png/webp, responde 404 para los demás y agrega `nosniff`.
El cliente HTTP conserva FormData y deja que el navegador defina el boundary.
La vista previa utiliza una URL local que se revoca al reemplazarla o desmontar.

## Temporadas y videos

- `GET /api/seasons?seriesId=...` lista las temporadas ordenadas por número.
- Editar abre un diálogo con número, nombre, descripción, publicación y póster.
  Los textos se guardan mediante `translations`, conforme al contrato existente.
- El nuevo endpoint complementario `POST /api/seasons/{id}/poster` reutiliza el
  almacenamiento y validación de pósteres, sin alterar los DTO de temporadas.
- Cada formulario tiene guardado propio. Crear una temporada la selecciona;
  editar conserva la selección anterior salvo que se edite la temporada activa.
- Ver selecciona una temporada y consulta `GET /api/videos?seasonId=...`.
- Subir video se habilita con una temporada seleccionada y abre otro diálogo.
  Registra título, descripción, número de episodio y duración en segundos.
- El DTO de video requiere `filepath`: se envía el nombre del archivo como
  metadato legado, no una ruta del dispositivo ni una ruta de almacenamiento.
  El original real se sube como campo multipart `file` mediante
  `POST /api/videos/public/{publicId}/sources`, con límite de 20 GiB.
- La fuente se procesa por los workers existentes; recibirla no equivale a que
  ya esté lista para reproducción. La lista no inventa estados de publicación
  de videos ni porcentajes que el contrato de detalle no devuelve.
- Si falla el archivo después de guardar metadatos, reintentar dentro del mismo
  modal usa el ID ya creado. Cerrar ese modal descarta el estado local de reintento.
- Los diálogos bloquean cierre, campos y doble envío durante la operación y
  cancelan la solicitud del cliente al desmontarse.

Las pruebas anteriores se adaptaron para permanecer en la URL de edición después
de guardar. La regresión de escritura en temporadas y videos captura el valor
del evento antes de ejecutar el actualizador de estado: leer `event.currentTarget`
dentro del actualizador podía encontrar `null` y desmontar la pantalla.

El selector controlado sincroniza checks, resumen y etiquetas seleccionadas sin
duplicar actualizaciones internas. Reutiliza un comparador por idioma y renderiza
solo las opciones coincidentes al buscar; conserva selecciones filtradas mediante
campos ocultos para el envío. Esto reduce el trabajo con catálogos grandes.

Validación del 17 de octubre de 2026: 242 pruebas de React correctas y una de
integración de sesión omitida por configuración; 14 pruebas de navegador correctas,
incluido un catálogo de 1,000 etiquetas; 7 pruebas API/MySQL correctas con 343
aserciones. Lint, build, tipos E2E, YAML, contenedor Symfony y sintaxis PHP correctos.
Las pruebas de navegador usan Chromium; el cierre del proceso reportado en Opera
no se reprodujo en este entorno y su confirmación en Opera queda pendiente.

## Pruebas

```bash
cd frontend
npm run lint
npm run test:run
npm run build
npm run test:e2e:typecheck
npm run test:e2e:browser -- series-workspace.spec.ts series-editor.spec.ts poster-drop.spec.ts tag-multiselect.spec.ts
```

Playwright simula las APIs; cubre español/inglés, validación del archivo,
preview, multipart, reintento sin duplicar, etiquetas controladas y edición sin
reemplazar etiquetas sin cambios ni póster. También cubre escritura de los campos
en los modales de temporadas y episodios y la habilitación de sus botones.
La prueba PHPUnit usa Symfony y MySQL reales y exige una base cuyo
nombre termine en `_test`; crea y elimina únicamente sus fixtures:

```bash
docker compose exec -T php php bin/phpunit tests/Api --filter 'SeriesPosterTest|SeasonIntegrityTest|VideosControllerTest'
```

Comprueba 401/403, admin/superusuario, archivo ausente, formato y tamaño
inválidos, nombre seguro independiente del original, archivo almacenado,
URL persistida, reemplazo y serie inexistente. También verifica creación y edición
de temporada usando `translations`, y subida de su póster con admin/superusuario.
