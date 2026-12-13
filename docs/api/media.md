**Elige tu idioma / Choose your language:** [Español](media.md) · [English](../en/api/media.md)

# Fuentes de video y administración de pistas

[Índice](../../README.md) · [Videos](videos.md) · [Operación](../operations/media.md) · [Validación](../testing/media-playback.md)

## Alcance

El video es el registro del catálogo. VideoSource representa una versión de su archivo original y tiene UUID propio. Subir un original no lo hace inmediatamente reproducible: primero se analiza, procesa y verifica. La fuente activa se referencia mediante video.current_source_id.

Todas las rutas siguientes requieren JWT y ROLE_ADMIN (incluido ROLE_SUPER_USER por herencia).

| Método | Ruta | Éxito |
|---|---|---|
| POST | /api/videos/public/{publicId}/sources | 201 |
| GET | /api/video-sources/{sourcePublicId}/tracks | 200 |
| PATCH | /api/video-sources/{sourcePublicId}/tracks/{trackId} | 200 |
| POST | /api/video-sources/{sourcePublicId}/subtitles | 201 |

No existe en este grupo una ruta DELETE independiente de fuentes. La retirada está integrada en la eliminación de contenido.

## Subir un original

Enviar multipart/form-data con el campo file. El DTO limita el original a 20 GiB; Nginx/PHP también deben admitir la carga. No establecer manualmente Content-Type en curl: este genera el boundary.

```bash
curl --request POST \
  "http://localhost/api/videos/public/$VIDEO_ID/sources" \
  --header "Authorization: Bearer $TOKEN" \
  --form "file=@/ruta/al/original.mp4"
```

La respuesta incluye publicId, videoPublicId, version, status, originalFilename, sizeBytes, sha256 y createdAt. La versión se asigna bajo bloqueo; el archivo se guarda con una clave administrada, no con una ruta elegida por el cliente. El registro y el evento video_source.probe_requested se confirman en la misma transacción.

El almacenamiento compensa errores anteriores al commit; si el resultado del commit es ambiguo conserva el archivo para no borrar un original posiblemente registrado. MySQL y el sistema de archivos no forman una transacción distribuida.

## Análisis y procesamiento

1. Outbox envía ProbeVideoSource a media_probe.
2. El handler reclama mediante claimToken/lockedUntil y ejecuta ffprobe fuera de la transacción.
3. VideoSourceAnalysis guarda duración, formato, streams, códecs, idioma y características. La duración desconocida no sustituye automáticamente una duración existente.
4. Se sincronizan pistas por fuente e índice, conservando IDs y correcciones manuales.
5. MediaJob registra trabajos durables de extracción/preparación, enviados a media_process.
6. FFmpeg genera salidas; se verifican antes de publicarlas y marcar las pistas como ready.
7. Se activa la fuente elegible cuando sus trabajos y pistas requeridos están preparados. Un trabajo de un original antiguo no activa esa versión sobre un reemplazo.

Los reclamos, generaciones y transacciones cortas protegen frente a duplicados, trabajadores vencidos y resultados obsoletos. El procesamiento pesado ocurre fuera de las transacciones.

## Corregir metadatos de pistas

```json
{
  "locale": "en",
  "label": "Inglés estéreo",
  "isDefault": true,
  "isForced": false
}
```

Enviar este objeto por PATCH a la pista de su fuente. Los campos omitidos conservan su valor. Las correcciones se registran en metadataOverrides; los campos detectados se conservan por separado para no perder el resultado del análisis. La pista y la fuente deben pertenecer al mismo video.

El listado administrativo permite ver pistas pending y errores. La selección y representación para reproducción filtran por disponibilidad y por la fuente correspondiente; no deben ofrecer pistas pendientes, retiradas o de otra versión.

## Subtítulos externos

```bash
curl --request POST \
  "http://localhost/api/video-sources/$SOURCE_ID/subtitles" \
  --header "Authorization: Bearer $TOKEN" \
  --form "file=@/ruta/episodio.es.srt" \
  --form "locale=es" \
  --form "label=Español" \
  --form "isDefault=false" \
  --form "isForced=false"
```

Se admiten SRT y VTT en UTF-8, no vacíos y de hasta 5 MiB. Se rechazan contenido con bytes nulos y estructuras básicas inválidas. Los booleanos multipart admiten true/false y 1/0. La validación inicial no sustituye la comprobación durante el procesamiento. Una carga aceptada todavía puede tener processingStatus=pending.

## Retirada y límites

VideoSourceRetirement coordina la retirada de BD y la creación de cleanup_source. Los trabajos de limpieza sobreviven al borrado del contenido porque media_job conserva sus identificadores sin depender de claves foráneas a video/source. La limpieza física es posterior al commit y reintentable; la respuesta de eliminación no garantiza que haya terminado.

Quedan fuera del alcance actual el reproductor final, el manifiesto maestro que combine las variantes de video/audio y los endpoints autorizados de entrega de archivos. Un catálogo traducido no implica que el archivo tenga audio en esos idiomas.
