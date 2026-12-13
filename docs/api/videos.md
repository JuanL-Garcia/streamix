**Elige tu idioma / Choose your language:** [Español](videos.md) · [English](../en/api/videos.md)

# API de videos

[Índice](../../README.md) · [Pruebas](../testing/videos.md) · [Regionalización](regionalization.md)

## Rutas y permisos

Todas las rutas requieren JWT. ROLE_SUPER_USER hereda ROLE_ADMIN. «public» identifica el UUID público, no acceso anónimo.

| Método y ruta | Acceso | Éxito |
|---|---|---:|
| GET /api/videos | Autenticado | 200 |
| GET /api/videos/{id} | Autenticado | 200 |
| GET /api/videos/public/{publicId} | Autenticado | 200 |
| POST /api/videos | Administrador | 200 |
| PATCH /api/videos/{id} | Administrador | 200 |
| DELETE /api/videos/{id} | Administrador | 200 |

Sin autenticación: 401. Escrituras de usuario normal: 403. Los usuarios normales solo ven videos cuya temporada **y** serie están publicadas. Detalle inexistente o no visible: 404; administradores pueden consultar contenido no publicado. Videos no tiene publicación independiente.

La consulta pública admite UUID v4 con guiones, incluso en mayúsculas; se normaliza a minúsculas. UUID inválido o desconocido: 404. Actualización y eliminación siguen usando el ID numérico.

## Listado y representación

GET /api/videos acepta seasonId opcional, page (1), limit (10) y locale. Los tres parámetros numéricos deben ser enteros positivos representables por PHP, sin signos, decimales, espacios ni ceros iniciales. Arrays, valores vacíos o inválidos producen 400. No hay un máximo funcional configurado para limit; no implica soporte de combinaciones arbitrariamente grandes de page y limit.

Orden: episodeNumber ASC, id ASC. Un seasonId sin resultados visibles devuelve lista vacía y total 0. No hay búsqueda, filtro directo por serie ni orden configurable. El sobre incluye code, message, timestamp, data y pagination (page, limit, total, pages).

La representación incluye id, publicId, title, description, slug, locale, resolvedLocale, availableLocales, seasonId, filepath, duration, episodeNumber, thumbnail, tracks, selectedTracks, createdAt y updatedAt. locale selecciona el catálogo, no las preferencias de audio y subtítulos.

## Creación

POST /api/videos?locale=es, con Authorization: Bearer y Content-Type: application/json:

```json
{
  "seasonId": 1,
  "episodeNumber": 1,
  "title": "Piloto",
  "description": "Primer episodio de la serie.",
  "filepath": "/media/dr-house/season-1/episode-1/master.m3u8",
  "duration": 2640,
  "thumbnail": "https://example.com/images/pilot.jpg",
  "translations": [
    {"locale": "en", "title": "Pilot", "description": "First episode of the series."}
  ]
}
```

seasonId existente (404 si falta la temporada); episodeNumber positivo y único dentro de ella; duration entero mayor o igual a cero, en segundos. title directo obligatorio y no vacío, hasta 255 caracteres; description hasta 2000. filepath obligatorio, máximo 500 y no vacío después de trim. La normalización solo valida, no recorta el valor almacenado. thumbnail opcional, hasta 500 caracteres: actualmente no se valida como URL.

El endpoint registra la ruta; no sube archivos, comprueba su existencia ni transcodifica. UUID y slugs se generan automáticamente. No se aceptan cambios de publicId mediante los DTO.

## PATCH y traducciones

Campos omitidos conservan su valor. seasonId, episodeNumber, filepath y duration con null conservan su valor. thumbnail:null borra la imagen; description:null borra la descripción del idioma. title:null se rechaza. Un slug explícito válido cambia el slug; slug:null conserva el existente o permite generar uno si falta.

translations debe ser una lista; null y locales repetidos se rechazan con 400. Una traducción nueva necesita título. El idioma se normaliza (EN → en, en_GB → en-gb); el texto directo se aplica primero y después las entradas de translations. Los cambios de catálogo no modifican preferencias de reproducción.

## UUID y slugs

Video.publicId es un UUID v4 generado al construir la entidad. Se almacena como CHAR(36), NOT NULL y UNIQUE; no tiene setter. Es independiente de la ubicación y de las traducciones. La API consulta metadatos por UUID; el frontend decide la URL del reproductor.

VideoTranslationService genera:

```text
{tituloSerie}-{seasonNumber}-{episodeNumber}-{locale}
Dr-House-1-1-es
Dr-House-1-1-en
```

El título de la serie usa el idioma solicitado y su fallback; si no hay título utilizable se usa Series-{id}. Normaliza a ASCII con guiones y conserva mayúsculas. No incorpora el título del episodio. Si el candidato está ocupado dentro del idioma, añade -{publicId}. Recorta únicamente el prefijo de la serie para respetar 255 caracteres, conservando números, idioma y UUID.

Prioridad: slug explícito → slug existente → generación. Renombrar la serie/video, renumerar o mover no regenera slugs existentes. Una traducción nueva usa la ubicación actual. No hay redirecciones de slugs implementadas.

La consulta previa de colisiones no sustituye al índice único: solicitudes simultáneas pueden terminar en 409. No hay reintento automático tras un flush fallido. Los escenarios concurrentes no forman parte de las pruebas actuales.

## Conflictos y migraciones

| Restricción | Clave HTTP 409 |
|---|---|
| Número ocupado en una temporada | video_conflict.number |
| Slug ocupado en un idioma | video_conflict.slug |
| Traducción duplicada en BD | video_conflict.translation |

Los mensajes usan el idioma de interfaz; locale del catálogo puede ser distinto. Los locales duplicados en el payload se rechazan antes con 400. Los títulos pueden repetirse; solo la combinación temporada/número es única.

- Version20260928000000: public_id único; completa videos existentes con UUID v4.
- Version20260928000001: uniq_video_season_episode sobre season_id y episode_number. Aborta si detecta duplicados; no borra ni renumera registros.

MySQL realiza commits implícitos con DDL: respaldar y ejecutar sin escrituras concurrentes. El down de UUID elimina los identificadores públicos; no usarlo si deben conservarse enlaces. No sustituir migraciones por schema:update --force.

## Movimiento y eliminación

PATCH que cambia de serie guarda el movimiento y reconstruye los agregados de ambas series en una transacción. Cambiar temporada dentro de la misma serie no reconstruye agregados. UUID, slugs existentes, pistas, progreso, preferencias y etiquetas del video se conservan. Un conflicto o fallo revierte la operación completa.

DELETE elimina video, traducciones, pistas, progreso, preferencias y relaciones video_tag mediante los mappings de Doctrine y cascadas. No elimina usuarios, temporada, serie ni las entidades Tag. Reconstruye series_tag_aggregated, preservando etiquetas directas y las heredadas de otros videos. Borrado y reconstrucción comparten transacción; cualquier fallo revierte los cambios en BD. Un segundo DELETE devuelve 404.

La eliminación integra VideoSourceRetirement para registrar la limpieza física diferida de originales y salidas. Los trabajos cleanup_source sobreviven al borrado del contenido y se procesan después del commit; la respuesta no implica limpieza física terminada. No ofrece una vista previa propia. La respuesta exitosa es 200 sin data; consultar el ID o UUID eliminado devuelve 404.

## Fuentes y reproducción

La carga, pistas y preparación se documentan en [fuentes y pistas](media.md). La selección para reproducción ofrece únicamente pistas disponibles de la fuente correspondiente. Registrar filepath en el CRUD no crea una fuente ready.

Sesiones multidispositivo, progreso y Mercure: [contrato](playback.md).

## Validación

La suite completa pasó con **20 pruebas y 630 verificaciones, sin avisos ni fallos** el 29 de septiembre de 2026. Cobertura y límites en [pruebas de Videos](../testing/videos.md).
