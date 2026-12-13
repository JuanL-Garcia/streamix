**Elige tu idioma / Choose your language:** [Español](series.md) · [English](../en/api/series.md)

# API de Series

Revisión: 26 de septiembre de 2026. [Índice](../../README.md) · [Regionalización](regionalization.md) · [Pruebas](../testing/series.md).

## Rutas y permisos

Enviar `Authorization: Bearer <jwt>`. `ROLE_SUPER_USER` hereda `ROLE_ADMIN`.

| Método y ruta | Permiso | Éxito |
|---|---|---:|
| GET /api/series | Usuario autenticado | 200 |
| GET /api/series/{id} | Usuario autenticado | 200 |
| POST /api/series | Administrador | 200 |
| PATCH /api/series/{id} | Administrador | 200 |
| DELETE /api/series/{id} | Administrador | 200 |
| GET /api/series/{id}/deletion-preview | Administrador | 200 |

Sin autenticación: 401. Escrituras o vista previa con usuario normal: 403. Serie inexistente: 404. Usuarios normales solo ven series publicadas; consultar una no publicada devuelve 404 y los listados/totales la excluyen.

El sobre contiene `code`, `message`, `timestamp` y `data` cuando no es null. El listado agrega `pagination` al mismo nivel que `data`. Crear/actualizar devuelve `data: {"id": 123}`; eliminar omite `data`.

## Listado y detalle

| Parámetro | Comportamiento |
|---|---|
| page / limit | Predeterminados 1 / 10; mínimo efectivo 1 para ambos |
| search | Busca título, descripción o slug en todas las traducciones |
| ageRating | Igualdad con la clasificación indicada |
| tags[] | Códigos canónicos o slugs en los idiomas candidatos del locale |
| match | `all` predeterminado; `any` acepta al menos una etiqueta |
| sort | `updatedAt` predeterminado o `title` localizado con fallback |
| order | `DESC` predeterminado o `ASC` |
| locale | Idioma solicitado; si se omite, idioma de interfaz |

Ejemplo: `GET /api/series?locale=es&page=1&limit=10&tags[]=drama&match=all&sort=title&order=ASC`.

Cada elemento/detalle incluye `id`, `title`, `description`, `slug`, `locale`, `resolvedLocale`, `availableLocales`, `ageRating`, `ageLabel`, `poster`, `tags`, `isPublished`, `createdAt` y `updatedAt`. `tags` contiene slugs localizados de las etiquetas directas. Los filtros también consideran etiquetas heredadas de videos mediante `series_tag_aggregated`.

`pagination` contiene `page`, `limit`, `total` y `pages`. Sin coincidencias devuelve `data: []`, `total: 0`, `pages: 0`; una página superior al total devuelve lista vacía conservando el total real.

El filtro usa una subconsulta correlacionada que cuenta etiquetas distintas, sin agrupar la consulta principal. `PaginationService` clona el QueryBuilder y usa Doctrine Paginator con `fetchJoinCollection: false` y output walkers. No se debe asumir que esa configuración admite cualquier consulta futura con colecciones fetch-join; verificar cardinalidad al reutilizarla.

## Creación

```http
POST /api/series?locale=es
Content-Type: application/json
```

```json
{
  "title": "Serie de ejemplo",
  "description": "Descripción en español",
  "poster": "https://example.com/poster.jpg",
  "isPublished": false,
  "tags": [],
  "translations": [{"locale": "en", "title": "Example series"}]
}
```

El título directo es obligatorio en `CreateSeriesDTO` (3–255 caracteres), incluso si se envía `translations`. Descripción directa: máximo 2000 caracteres. `poster` admite URL o null. `isPublished` se inicia en false, `tags` y `translations` en listas vacías.

`ageRating` omitido o null se guarda como **13 (PG-13)**. Valores admitidos: 0, 7, 13, 17 y 18; otros valores producen 400.

Las etiquetas deben existir. En creación se compara el número de etiquetas encontradas con el de entradas: enviar identificadores únicos, uno por etiqueta; duplicados pueden producir 400. No se crean etiquetas implícitamente.

## Actualización parcial

```http
PATCH /api/series/123?locale=es
Content-Type: application/json
```

```json
{"poster": null, "tags": [], "ageRating": 13}
```

| Campo | Omitido | null | Valor enviado |
|---|---|---|---|
| poster | Conserva | Elimina poster | Sustituye con URL válida |
| ageRating | Conserva | Conserva | Sustituye si es válido |
| isPublished | Conserva | Conserva | Actualiza booleano |
| tags | Conserva | Conserva | Reemplaza etiquetas directas; [] las elimina |
| description | Conserva | Borra descripción del idioma | Actualiza descripción |

El título directo, si se envía, tiene longitud de 3–255; la descripción directa de PATCH admite hasta 1000 caracteres según `UpdateSeriesDTO`. El servicio de traducciones admite descripciones de hasta 2000 en entradas de `translations`. Se documenta esta diferencia existente, sin cambiar validaciones.

En PATCH se deduplican valores idénticos de `tags`; se resuelven todas las etiquetas antes de cambiar relaciones. Si alguna falta, responde 400 sin guardar los cambios. No combinar código y slug de una misma etiqueta como si fueran dos distintas: la deduplicación compara cadenas, no identidades.

Los textos directos se aplican al locale solicitado; `translations` permite actualizar varios idiomas. Crear una traducción requiere título; no se copia desde otro idioma. `translations` debe ser una lista y no acepta null. Slug omitido se conserva o se genera al crear. Ver reglas de [regionalización](regionalization.md).

## Etiquetas y transacciones

Crear y actualizar guardan la serie y sus relaciones y reconstruyen el agregado dentro de `wrapInTransaction`. El agregado une etiquetas directas con las de videos. Quitar etiquetas directas no elimina una etiqueta todavía heredada de un video.

Si falla la reconstrucción, se revierte la transacción: ni serie, traducciones, relaciones directas ni agregado quedan parcialmente guardados. El fallo controlado de agregación se comprobó con HTTP 500; al retirarlo, ambas operaciones volvieron a responder 200.

## Confirmación y eliminación

1. El administrador consulta `GET /api/series/{id}/deletion-preview?locale=es`.
2. El frontend muestra `data.confirmationMessage` como texto y ofrece confirmar/cancelar.
3. Solo si confirma, envía `DELETE /api/series/{id}` y actualiza la navegación/listados.

La vista previa devuelve `id`, `title`, `locale`, `resolvedLocale`, `seasonCount`, `videoCount` y `confirmationMessage`. Incluye temporadas vacías y contenido no publicado. No modifica contenido y responde con `Cache-Control: private, no-store`. Los conteos son una instantánea; no bloquean cambios posteriores ni constituyen un token obligatorio para DELETE.

El mensaje usa catálogos ICU en español e inglés con pluralización; `resolvedLocale` describe el idioma del título, no necesariamente el mensaje. El sobre general usa el idioma de interfaz. Para más idiomas consultar [regionalización](regionalization.md#incorporar-otro-idioma).

El borrado mediante el endpoint elimina temporadas, videos, traducciones, pistas, relaciones de etiquetas, progreso y preferencias por video dependientes. Conserva usuarios y etiquetas compartidas. No existe una tabla independiente de «continuar viendo»: al desaparecer el progreso no quedan referencias reutilizables. Recrear una serie genera nuevas entidades e identificadores.

La cascada combina relaciones Doctrine/orphanRemoval y restricciones de BD; esta garantía corresponde al endpoint, no a un DELETE SQL directo. No se implementa aquí la eliminación física de archivos multimedia. La confirmación visual del frontend continúa pendiente de integración.

## Archivos de referencia

- `symfony/config/routes/streaming_app/series.yaml`
- `symfony/src/Controller/Series/SeriesController.php`
- `symfony/src/DTO/Series/CreateSeriesDTO.php` y `UpdateSeriesDTO.php`
- `symfony/src/Service/PaginationService.php`
- `symfony/src/Service/SeriesTagAggregatorService.php`
- `symfony/src/Service/SeriesResponseTransformer.php`
- `symfony/src/Service/ContentTranslationService.php`
- `symfony/translations/series_deletion+intl-icu.{es,en}.yaml`
