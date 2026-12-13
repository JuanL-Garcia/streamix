# Miniaturas y edición de episodios

## Funcionalidad

La lista de episodios muestra la miniatura y un botón Editar. La edición permite guardar metadatos sin volver a subir el archivo. La subida inicial utiliza el mismo modal con traducciones de título y descripción. Duración, segmentos, audio y subtítulos quedan bloqueados hasta confirmar que el video está procesado; ver [subida unificada](video-upload-unified.md).

La API POST/PATCH de videos admite `introStart`, `introEnd`, `creditsStart` y `creditsEnd`, y GET devuelve esos campos más `playbackReady`. No requiere migración: los campos de tiempo ya existían en la entidad y el esquema. PATCH conserva los campos omitidos y permite borrar un tramo enviando sus dos valores como `null`.

Los tiempos son segundos enteros no negativos. Cada tramo requiere inicio y fin, con fin posterior al inicio. Si se conoce la duración, no se permite excederla. Los créditos deben comenzar después de la intro. Los errores de validación no guardan cambios parciales.

## Vista previa administrativa

Cuando `playbackReady` es verdadero, el editor carga un reproductor HTML con controles básicos. Usa la descripción y entrega HLS existentes, con autenticación Bearer en listas y segmentos y acceso administrativo a contenido no publicado. No crea sesiones de reproducción ni consulta o guarda progreso, preferencias o eventos de visualización. Los botones Usar tiempo actual copian los segundos del reproductor al campo correspondiente; los cambios solo se guardan al pulsar Guardar.

`hls.js` se carga dinámicamente al abrir una vista previa; no se carga en login ni en el dashboard. La vista requiere soporte MediaSource compatible con hls.js. No se envían tokens por URL ni a destinos externos; no se publica el archivo original. Al cerrar se destruye el reproductor y se detiene la descarga.

## Miniaturas

`VideoThumbnail` extrae un fotograma con FFmpeg y publica un JPEG de 480 px de ancho bajo `public/uploads/thumbnails/{sourcePublicId}.jpg`, siguiendo el almacenamiento público de imágenes ya usado para pósteres. El nombre depende de la versión de la fuente. No se incluyen nombres de archivo originales ni rutas internas en la URL. Estas imágenes son públicas; los videos siguen protegidos.

La generación forma parte de `prepare_video`; se actualiza `video.thumbnail` al activar la fuente procesada. La publicación de la imagen es atómica y repetir la generación conserva el archivo ya existente. El despliegue debe preparar el directorio escribible por el usuario app:

```bash
docker compose exec --user root php sh -c 'mkdir -p /var/www/html/public/uploads/thumbnails && chown app:app /var/www/html/public/uploads/thumbnails && chmod 755 /var/www/html/public/uploads/thumbnails'
docker compose exec php php bin/console cache:clear --no-debug
docker compose exec php php bin/console messenger:stop-workers --no-debug
docker compose exec php php bin/console app:videos:thumbnails --no-debug
```

El comando completa hasta 100 miniaturas faltantes por ejecución, incluyendo fuentes analizadas existentes, sin reconvertir ni volver a subir videos. Conserva imágenes ya asignadas y usa la fuente activa o, si aún no existe, la última fuente analizada. Ante un fallo, corrige permisos/disponibilidad del original y repite el comando. Las imágenes generadas se excluyen de Git; debe incluirse este directorio en las políticas de respaldo y limpieza de imágenes.

## Validación

- `VideosControllerTest`: creación, edición, conservación, borrado y rechazo de tiempos inválidos en MySQL de pruebas.
- `MediaPipelineRegressionTest`: generación real JPEG con clip sintético y FFmpeg; tamaño, publicación y generación repetible.
- `video-editor.spec.ts`: miniatura en listado, edición ES/EN, reproducción HLS real de fixture sintético, captura de tiempo, validación y PATCH sin subida ni llamadas de progreso.
- `series-workspace.spec.ts`: regresiones de creación de series, temporadas y subida de episodios.

El fixture `frontend/e2e/fixtures/preview/` contiene tres segundos de imagen y tono generados con FFmpeg. El segmento MPEG-TS tiene extensión `.ts.bin` para evitar que TypeScript intente compilarlo; la prueba lo sirve como `.ts` con `video/mp2t`.

## Rediseño del editor

La edición incorpora cuatro pestañas y visualización HH:MM:SS; la API conserva segundos. Consulta [Rediseño del editor](video-editor-redesign.md) para contratos de pistas, validación y pruebas.
