**Elige tu idioma / Choose your language:** [Español](regionalization.md) · [English](../en/api/regionalization.md)

# Regionalización por idioma

Implementada el 19 de septiembre de 2026. Documentación revisada el 26 de septiembre de 2026. Alcance: idiomas, sin países/territorios.
Posters, thumbnails, clasificación de edad y archivos de video siguen compartidos.

## Modelo

- series_translation: título, descripción y slug por idioma.
- tag_translation: nombre y slug por idioma.
- season_translation: nombre, descripción y slug por idioma.
- video_translation: título, descripción y slug por idioma.
- Una traducción por entidad/idioma; slug único por idioma dentro de cada tipo.
- tag.code es obligatorio y único, independiente de los nombres traducidos.
- Retirados: series.title/description, tag.name/slug, season.name/description y video.title/description.
- Códigos de idioma de hasta 35 caracteres, normalizados a minúsculas con guiones.

## Interfaz y reproducción

user.language se renombró a user.interface_locale conservando sus valores.
APP_DEFAULT_LOCALE configura el idioma predeterminado (actualmente es).
La interfaz usa la preferencia del usuario autenticado. En solicitudes anónimas,
Accept-Language negocia los idiomas configurados (es, en); sin cabecera se usa el predeterminado.
Agregar idiomas de interfaz también requiere sus archivos de mensajes.

Los textos del catálogo usan ?locale=... si existe; de otro modo, el idioma de interfaz.
Ese parámetro no modifica preferencias ni selección de audio/subtítulos.
La reproducción usa preferencia por video, después preferencia de audio/subtítulos del usuario
(variante y base), después pista predeterminada y finalmente primera pista disponible.

GET /api/me expone preferences.interfaceLocale, preferredAudioLocale,
preferredSubtitleLocale y subtitlesEnabled.
PATCH /api/me/preferences acepta esas cuatro propiedades de forma independiente:

    {"interfaceLocale":"es","preferredAudioLocale":"ja","preferredSubtitleLocale":"es","subtitlesEnabled":true}

Audio y subtítulos admiten null para usar selección predeterminada.
Registro acepta interfaceLocale; language se mantiene como alias de entrada compatible.

## Fallback

Exacto → variantes más generales → predeterminado y sus variantes generales → primera
traducción ordenada por código. Sin traducciones se devuelve null.
Ejemplo: en-GB → en → es.
Respuestas incluyen locale (solicitado), resolvedLocale (utilizado) y availableLocales.
Ordenar series por título o etiquetas por nombre usa la misma regla.
La búsqueda de series/etiquetas continúa buscando en todas las traducciones.

## Endpoints

| Recurso | Listar/crear | Leer/actualizar/eliminar |
|---|---|---|
| Series | GET/POST /api/series | GET/PATCH/DELETE /api/series/{id} |
| Etiquetas | GET/POST /api/tags | GET/PATCH/DELETE /api/tags/{id} |
| Temporadas | GET/POST /api/seasons | GET/PATCH/DELETE /api/seasons/{id} |
| Videos | GET/POST /api/videos | GET/PATCH/DELETE /api/videos/{id} |

Escrituras requieren ROLE_ADMIN o superior. Lecturas requieren autenticación.
Temporadas admiten seriesId; videos admiten seasonId; ambos admiten page y limit.
Usuarios normales solo ven temporadas publicadas dentro de series publicadas y sus videos.

Ejemplo POST /api/seasons?locale=es:

    {"seriesId":1,"seasonNumber":1,"name":"Primera temporada","isPublished":true,"translations":[{"locale":"en","name":"First season"}]}

Ejemplo POST /api/videos?locale=es:

    {"seasonId":1,"episodeNumber":1,"title":"El inicio","filepath":"/media/episode-1/master.m3u8","duration":1440,"translations":[{"locale":"en","title":"The beginning"}]}

PATCH acepta textos directos para el locale solicitado o una lista translations.
Campos omitidos conservan su valor; description:null elimina solo esa descripción.
Crear una traducción requiere título/nombre: no se copia desde otro idioma.
Al actualizar se conserva el slug salvo cambio explícito; al crear se genera si se omite.
Slugs duplicados por idioma producen conflicto. Locales inválidos o repetidos en translations producen 400.

## Migración y verificación

Version20260919000000 crea traducciones faltantes, copia textos históricos a es, preserva
traducciones existentes, renombra el idioma de interfaz y retira columnas duplicadas.
Aborta antes de modificar el esquema si los textos antiguos de series/etiquetas difieren
de sus traducciones españolas. Esos casos requieren conciliación.
También reconcilia diferencias anteriores de índices y tipos con Doctrine.

MySQL aplica commits implícitos al modificar el esquema; se requiere respaldo previo.
El método down no elimina traducciones. Volver atrás requiere restaurar respaldo y código anterior.

Validación realizada:
- Migración y esquema en copia aislada.
- Segunda copia con temporada/video históricos: comparación exacta de textos, imágenes, archivos y preferencias.
- PHPUnit en la validación inicial: 9 pruebas, 97 verificaciones.
- Última ejecución completa registrada tras añadir la vista previa: 10 pruebas, 184 verificaciones. Ver [registro de pruebas](../testing/series.md).
- Validación de contenedor, YAML y esquema local.
- Aplicada a streaming con respaldo previo en symfony/var/backups (ignorado por Git).


## Vista previa de eliminación de series

GET /api/series/{id}/deletion-preview requiere JWT y ROLE_ADMIN o ROLE_SUPER_USER.
No elimina datos. DELETE /api/series/{id} conserva su contrato y debe enviarse solo
tras la confirmación del administrador en el frontend.

El parámetro opcional locale selecciona el idioma del título y del mensaje de confirmación.
Si se omite, usa el idioma de interfaz del usuario, independiente del audio y subtítulos.
Los catálogos ICU del dominio series_deletion incluyen español e inglés y manejan plurales.
Se utiliza el fallback de Symfony para otras variantes de idioma.

La respuesta conserva el sobre habitual code, message, timestamp y data.
Dentro de data se incluyen id, title, locale, resolvedLocale, seasonCount, videoCount
 y confirmationMessage. resolvedLocale indica el idioma utilizado para el título.
El mensaje general del sobre conserva el idioma de interfaz.

Incluye todas las temporadas y videos, publicados o no, sin depender de la paginación.
Cuenta correctamente temporadas vacías. Cache-Control: private, no-store.
Los conteos corresponden al instante de consulta; no bloquean cambios posteriores.
El frontend debe mostrar confirmationMessage como texto, no como HTML.

Respuestas: 200 para administradores, 401 sin autenticación, 403 para usuarios normales,
404 si la serie no existe y 400 si el locale tiene formato inválido.

## Incorporar otro idioma

1. Crear las traducciones de contenido con `translations`, identificadas por `locale`. La BD admite más idiomas sin crear nuevas columnas ni tablas por idioma.
2. Añadir los catálogos de mensajes de la interfaz para el idioma nuevo y `translations/series_deletion+intl-icu.<locale>.yaml` con las claves `untitled` y `confirmation`. Mantener los parámetros `title`, `seasonCount` y `videoCount` y adaptar las reglas ICU de pluralización.
3. Añadir el idioma a `supportedLocales` de `LocaleSubscriber` en `config/services.yaml` para la negociación de `Accept-Language`. `APP_DEFAULT_LOCALE` solo cambia si se desea otro predeterminado global.
4. Validar mensajes, fallback, plurales y preferencias independientes de reproducción. No existe traducción automática; un catálogo faltante utiliza el fallback configurado.

## Contrato de Series y evidencias

El detalle de creación, actualización, etiquetas, clasificación predeterminada y borrado en cascada está en [API de Series](series.md). Las verificaciones automatizadas y manuales, incluido el rollback ante fallos de agregación, están en [pruebas de Series](../testing/series.md).

## Vista previa de eliminación de temporadas

GET /api/seasons/{id}/deletion-preview devuelve nombres localizados de temporada y serie, conteo de videos y confirmación ICU. Ver [contrato y pruebas](seasons.md). Suite completa tras añadir esta cobertura: 11 pruebas y 311 verificaciones.

## Restricciones y slugs de temporadas

Version20260926000000 garantiza número único por serie y nombre normalizado único por serie/idioma. Los slugs nuevos combinan título de serie y nombre de temporada; los existentes se conservan al renombrar o mover. Conflictos: 409 traducido. Ver [contrato](seasons.md) y [pruebas](../testing/seasons.md). Última suite: 13 pruebas y 389 verificaciones.

## UUID y slugs de videos

Videos expone publicId independiente del idioma. Los slugs nuevos siguen tituloSerie-numeroTemporada-numeroEpisodio-locale, conservan mayúsculas y añaden el UUID ante colisión. Los existentes permanecen estables al renombrar o mover. Ver [API de videos](videos.md) y [regresiones permanentes](../testing/videos.md).
