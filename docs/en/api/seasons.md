**Language / Idioma:** [English](seasons.md) · [Español](../../api/seasons.md)

# Seasons API

[Installation guide](../../../README.en.md) · [Regionalization](regionalization.md) · [Tests — Spanish](../../testing/seasons.md)

## Routes and permissions

All routes require JWT. ROLE_SUPER_USER inherits ROLE_ADMIN.

| Method and route | Permission | Success |
| --- | --- | ---: |
| GET /api/seasons | Authenticated user | 200 |
| GET /api/seasons/{id} | Authenticated user | 200 |
| POST /api/seasons | Administrator | 200 |
| PATCH /api/seasons/{id} | Administrator | 200 |
| DELETE /api/seasons/{id} | Administrator | 200 |
| GET /api/seasons/{id}/deletion-preview | Administrator | 200 |

Without authentication: 401. Writes or previews without administrative permission: 403. Regular users only see published seasons within published shows; nonexistent or invisible details return 404.

The envelope contains code, message, timestamp, and data when applicable. Lists return an array and pagination at the same level (page, limit, total, pages). Creation, updates, and reads return the transformed season; DELETE returns 200 without data.

## Listing and representation

GET /api/seasons accepts positive seriesId, page (1), limit (10), and locale. Ordering is seasonNumber ASC, then id ASC. PaginationService applies a minimum of 1 to page and limit. Invalid seriesId returns 400; valid filters with no matches return 200 with an empty list. Search and arbitrary sorting are not implemented.

Representation includes id, seriesId, seasonNumber, name, description, slug, locale, resolvedLocale, availableLocales, poster, isPublished, createdAt, and updatedAt. Catalog language uses locale or interface language with fallback; it does not change playback preferences.

## Creation and updates

POST /api/seasons?locale=es accepts seriesId, seasonNumber, name, description, poster, isPublished, slug, and translations. The show must exist (404 otherwise). Direct name is required, 3–120 characters; number is 1–999, defaults to 1, and cannot be null. isPublished starts false. Description is limited to 2000 characters; poster is a URL up to 500 characters or null.

PATCH /api/seasons/{id} preserves omitted fields:

| Field | null | Supplied value |
| --- | --- | --- |
| poster | Removes artwork | Updates URL |
| description | Clears this language's description | Updates text |
| seriesId | Preserves | Moves to an existing show |
| seasonNumber | Preserves | Updates number |
| isPublished | Preserves | Updates publication |
| name | Rejects | Updates name |
| slug | Preserves if present | Explicit change |
| translations | Rejects | Creates/updates entries |

A new translation requires a name; it is not copied from another translation. translations must be a list without duplicate locales. Direct names pass through the DTO (minimum 3); translations entries pass through ContentTranslationService (nonempty, maximum 120). The slug is generated when omitted during creation.

## Uniqueness and 409 conflicts

Version20260926000000 guarantees unique season number per show and unique name per show/language. normalized_name uses LOWER(TRIM(name)): case and outer whitespace are ignored, but accents and internal spaces remain significant. MySQL fills each translation's series_id and synchronizes it through the composite ON UPDATE CASCADE key.

One translation per season/language and one slug per language remain enforced. Different shows can each have a season named “Season 1.”

| Conflict | HTTP | Key |
| --- | ---: | --- |
| Number already used in the show | 409 | season_conflict.number |
| Name already used in show/language | 409 | season_conflict.name |
| Explicit slug already used in the language | 409 | season_conflict.slug |
| Duplicate database translation | 409 | season_conflict.translation |

Repeated locales in the payload return 400 before persistence. Messages use the interface language and expose no SQL. ApiExceptionSubscriber identifies MySQL errors 1062 and 1761 before the generic duplicate case.

## Stable slugs

SeasonTranslationService combines localized show title (or fallback) and season name, for example dragon-ball-temporada-1 or dr-house-temporada-1. It normalizes to ASCII with hyphens, caps at 255 characters while preferring word boundaries, and appends an 8-character hexadecimal suffix on collision, up to 5 attempts. The unique constraint protects simultaneous requests; a final collision returns 409.

Priority: explicit slug → existing slug → automatic generation. Renaming the show/season or moving the season preserves existing slugs. A new translation generates its slug using the current show. An explicit change can invalidate earlier links; redirects are not implemented.

Series, Videos, and Tags retain their earlier generation rules.

## Moves and transactions

Changing seriesId saves the move and rebuilds both shows' aggregates inside wrapInTransaction. Videos, progress, and preferences retain their identifiers. A conflict or aggregation failure rolls back changes. DELETE also shares a transaction with aggregate rebuilding, preserving direct tags and tags inherited from other videos.

## Deletion preview

GET /api/seasons/{id}/deletion-preview requires JWT and ROLE_ADMIN or ROLE_SUPER_USER. It neither deletes nor modifies content.

The response preserves code, message, timestamp, and data. data includes id, seriesId, name, seriesTitle, locale, resolvedLocale, seriesResolvedLocale, videoCount, and confirmationMessage. resolvedLocale identifies the season-name language; seriesResolvedLocale identifies the show-title language. Their fallbacks can differ.

locale selects the language; when absent, the user's interface preference is used. Audio and subtitles are independent. The general envelope message retains the interface language.

ICU catalogs season_deletion+intl-icu.es.yaml and season_deletion+intl-icu.en.yaml include untitled_season, untitled_series, and confirmation. The message uses name, seriesTitle, and videoCount with pluralization. To add languages, add the catalog and configure interface languages as described in [regionalization](regionalization.md).

Example Spanish response text:

> ¿Estás seguro de que deseas eliminar la temporada «Primera temporada» de la serie «Serie de ejemplo»? Se eliminarán 3 videos, junto con sus traducciones, pistas, progreso de reproducción y preferencias asociadas. Esta acción no se puede deshacer.

All videos are counted even if season/show is unpublished, independently of pagination. Responses use Cache-Control: private, no-store. Counts are a snapshot and do not lock against later changes.

Responses: 200 authorized, 401 unauthenticated, 403 regular user, 404 nonexistent season, 400 invalid locale.

## Confirmation and cascade

The frontend displays confirmationMessage as text and offers confirm/cancel. After confirmation it sends DELETE /api/seasons/{id}. The preview is not a mandatory deletion token.

The existing DELETE removes the season, videos, translations, tracks, progress, per-video preferences, and dependent associations through Doctrine. It rebuilds the show's aggregated tags in the same transaction; failures roll back deletion. It preserves the show, other seasons, users, and shared tags.

The original season-contract implementation did not delete media files physically. Current deferred source cleanup is described in [sources and tracks](media.md#retirement-and-scope-boundaries) and [Videos API](videos.md#moves-and-deletion).

## Persistence and verification

Mappings represent indexes and MySQL-managed columns. SeasonTranslationSchemaListener preserves the composite key in the expected schema. Derived fields are not written by the ORM; triggers belong to migrations and are not installed by schema:create.

The source document records migration application to streaming after a backup, with 0 seasons and 0 videos and no deleted data. Do not substitute schema:update --force for migrations.

Coverage and instructions remain in [season tests — Spanish](../../testing/seasons.md). The recorded complete suite had **13 tests and 389 checks without failures**.

The initial contract's pending frontend confirmation modal and physical-file cleanup were separate implementation stages. Consult the current installation guide for beta features; slug redirects remain outside this contract.
