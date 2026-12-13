**Elige tu idioma / Choose your language:** [Español](seasons.md) · [English](../en/api/seasons.md)

# API de temporadas

[Índice](../../README.md) · [Regionalización](regionalization.md) · [Pruebas](../testing/seasons.md)

## Rutas y permisos

Todas las rutas requieren JWT. ROLE_SUPER_USER hereda ROLE_ADMIN.

| Método y ruta | Permiso | Éxito |
|---|---|---:|
| GET /api/seasons | Usuario autenticado | 200 |
| GET /api/seasons/{id} | Usuario autenticado | 200 |
| POST /api/seasons | Administrador | 200 |
| PATCH /api/seasons/{id} | Administrador | 200 |
| DELETE /api/seasons/{id} | Administrador | 200 |
| GET /api/seasons/{id}/deletion-preview | Administrador | 200 |

Sin autenticación: 401. Escrituras o vista previa sin permiso administrativo: 403. Usuarios normales solo ven temporadas publicadas dentro de series publicadas; detalle inexistente o no visible: 404.

El sobre contiene code, message, timestamp y data cuando corresponde. Listar devuelve un array y pagination al mismo nivel (page, limit, total, pages). Crear, actualizar y consultar devuelven la temporada transformada; DELETE devuelve 200 sin data.

## Listado y representación

GET /api/seasons acepta seriesId positivo, page (1), limit (10) y locale. Ordena por seasonNumber ASC e id ASC. PaginationService aplica mínimo 1 a page y limit. seriesId inválido produce 400; un filtro válido sin resultados produce 200 con lista vacía. No implementa búsqueda ni orden arbitrario.

La representación incluye id, seriesId, seasonNumber, name, description, slug, locale, resolvedLocale, availableLocales, poster, isPublished, createdAt y updatedAt. El idioma del catálogo usa locale o el de interfaz, con fallback; no cambia preferencias de reproducción.

## Creación y actualización

POST /api/seasons?locale=es acepta seriesId, seasonNumber, name, description, poster, isPublished, slug y translations. La serie debe existir (404 si no existe). Nombre directo obligatorio, de 3–120 caracteres; número de 1–999, predeterminado 1 y no admite null. isPublished se inicia en false. Descripción de hasta 2000 caracteres; poster URL de hasta 500 caracteres o null.

PATCH /api/seasons/{id} conserva los campos omitidos:

| Campo | null | Valor enviado |
|---|---|---|
| poster | Elimina imagen | Actualiza URL |
| description | Borra descripción del idioma | Actualiza texto |
| seriesId | Conserva | Mueve a serie existente |
| seasonNumber | Conserva | Actualiza número |
| isPublished | Conserva | Actualiza publicación |
| name | Rechaza | Actualiza nombre |
| slug | Conserva si existe | Cambio explícito |
| translations | Rechaza | Crea/actualiza entradas |

Una traducción nueva necesita nombre; no se copia de otra traducción. translations debe ser una lista sin locales repetidos. Nombres directos pasan por el DTO (mínimo 3); entradas de translations pasan por ContentTranslationService (no vacías y máximo 120). El slug se genera si se omite al crear.

## Unicidad y conflictos 409

Version20260926000000 garantiza número único por serie y nombre único por serie e idioma. normalized_name se calcula con LOWER(TRIM(name)): ignora mayúsculas y espacios exteriores, pero distingue acentos y espacios internos. MySQL completa series_id de cada traducción y lo sincroniza mediante la clave compuesta ON UPDATE CASCADE.

Se conserva la unicidad de traducción por temporada/idioma y de slug por idioma. Dragon Ball y Dr. House pueden tener cada una una temporada llamada «Temporada 1».

| Conflicto | HTTP | Clave |
|---|---:|---|
| Número ocupado en la serie | 409 | season_conflict.number |
| Nombre ocupado en serie e idioma | 409 | season_conflict.name |
| Slug explícito ocupado en el idioma | 409 | season_conflict.slug |
| Traducción duplicada en BD | 409 | season_conflict.translation |

Locales repetidos dentro del payload producen 400 antes de persistir. Los mensajes usan el idioma de interfaz y no exponen SQL. ApiExceptionSubscriber identifica errores MySQL 1062 y 1761 antes del caso genérico de duplicados.

## Slugs estables

SeasonTranslationService combina el título localizado de la serie (o su fallback) con el nombre de temporada: dragon-ball-temporada-1 o dr-house-temporada-1. Normaliza a ASCII y guiones. Limita a 255 caracteres procurando cortar por palabras; ante colisión añade un sufijo hexadecimal de 8 caracteres, hasta 5 intentos. La restricción única protege solicitudes simultáneas; una colisión final responde 409.

Prioridad: slug explícito → slug existente → generación automática. Renombrar serie o temporada, o mover la temporada, conserva los slugs existentes. Una traducción nueva genera el suyo con la serie actual. Cambiarlo explícitamente puede invalidar enlaces anteriores: no hay redirecciones implementadas.

Series, Videos y Tags conservan su generación anterior.

## Movimiento y transacciones

Cambiar seriesId guarda el movimiento y reconstruye agregados de ambas series dentro de wrapInTransaction. Videos, progreso y preferencias conservan sus identificadores. Un conflicto o fallo del agregado revierte los cambios. DELETE también comparte transacción con la reconstrucción, conservando etiquetas directas y las heredadas de otros videos.

## Vista previa de eliminación

GET /api/seasons/{id}/deletion-preview requiere JWT y ROLE_ADMIN o ROLE_SUPER_USER. No elimina ni modifica contenido.

La respuesta conserva el sobre code, message, timestamp y data. Dentro de data incluye id, seriesId, name, seriesTitle, locale, resolvedLocale, seriesResolvedLocale, videoCount y confirmationMessage. resolvedLocale identifica el idioma del nombre de temporada; seriesResolvedLocale identifica el del título de serie. Ambos pueden tener fallbacks distintos.

El parámetro locale selecciona el idioma; sin él se usa la preferencia de interfaz del usuario. Audio y subtítulos son independientes. El mensaje general del sobre conserva el idioma de interfaz.

Los catálogos ICU season_deletion+intl-icu.es.yaml y season_deletion+intl-icu.en.yaml incluyen untitled_season, untitled_series y confirmation. El mensaje usa name, seriesTitle y videoCount, con pluralización. Para más idiomas añadir el catálogo y configurar los idiomas de interfaz según [regionalización](regionalization.md).

Ejemplo:

> ¿Estás seguro de que deseas eliminar la temporada «Primera temporada» de la serie «Serie de ejemplo»? Se eliminarán 3 videos, junto con sus traducciones, pistas, progreso de reproducción y preferencias asociadas. Esta acción no se puede deshacer.

Cuenta todos los videos, aunque la temporada o serie estén sin publicar. No depende de paginación. Responde con Cache-Control: private, no-store. Los conteos son una instantánea y no bloquean cambios posteriores.

Respuestas: 200 autorizado, 401 sin autenticación, 403 usuario normal, 404 temporada inexistente y 400 locale inválido.

## Confirmación y cascada

El frontend muestra confirmationMessage como texto y ofrece confirmar/cancelar. Tras confirmar envía DELETE /api/seasons/{id}. La vista previa no es un token obligatorio para borrar.

El DELETE existente elimina temporada, videos, traducciones, pistas, progreso, preferencias por video y asociaciones dependientes mediante Doctrine. Reconstruye las etiquetas agregadas de la serie dentro de la misma transacción; un fallo revierte el borrado. Conserva serie, otras temporadas, usuarios y etiquetas compartidas. No elimina físicamente archivos multimedia.

## Persistencia y verificación

Los mappings representan índices y columnas administradas por MySQL. SeasonTranslationSchemaListener conserva la clave compuesta en el esquema esperado. Los campos derivados no se escriben desde el ORM; los triggers pertenecen a la migración y schema:create no los instala.

La migración está aplicada a streaming, con respaldo previo; había 0 temporadas y 0 videos y no se eliminaron datos. No sustituir migraciones por schema:update --force.

Cobertura e instrucciones en [pruebas de Seasons](../testing/seasons.md). Última suite completa: **13 pruebas y 389 verificaciones, sin fallos**.

El backend queda validado para el alcance acordado. Queda pendiente conectar el modal del frontend; eliminación física de archivos y redirecciones de slugs no forman parte del cambio.
