**Language / Idioma:** [English](series.md) · [Español](../../api/series.md)

# Shows API

Revision: September 26, 2026. [Installation guide](../../../README.en.md) · [Regionalization](regionalization.md) · [Tests — Spanish](../../testing/series.md).

## Routes and permissions

Send `Authorization: Bearer <jwt>`. `ROLE_SUPER_USER` inherits `ROLE_ADMIN`.

| Method and route | Permission | Success |
| --- | --- | ---: |
| GET /api/series | Authenticated user | 200 |
| GET /api/series/{id} | Authenticated user | 200 |
| POST /api/series | Administrator | 200 |
| PATCH /api/series/{id} | Administrator | 200 |
| DELETE /api/series/{id} | Administrator | 200 |
| GET /api/series/{id}/deletion-preview | Administrator | 200 |

Without authentication: 401. Writes or previews by regular users: 403. Nonexistent show: 404. Regular users only see published shows; unpublished details return 404 and lists/totals exclude them.

The envelope contains `code`, `message`, `timestamp`, and `data` when non-null. Lists add `pagination` alongside `data`. Creation/updates return `data: {"id": 123}`; deletion omits `data`.

## List and detail

| Parameter | Behavior |
| --- | --- |
| page / limit | Defaults 1 / 10; effective minimum 1 for each |
| search | Searches title, description, or slug across translations |
| ageRating | Exact age-rating match |
| tags[] | Canonical codes or slugs in the locale's candidate languages |
| match | Default `all`; `any` requires at least one tag |
| sort | Default `updatedAt` or localized `title` with fallback |
| order | Default `DESC` or `ASC` |
| locale | Requested language; defaults to interface language |

Example: `GET /api/series?locale=es&page=1&limit=10&tags[]=drama&match=all&sort=title&order=ASC`.

Each list item/detail includes `id`, `title`, `description`, `slug`, `locale`, `resolvedLocale`, `availableLocales`, `ageRating`, `ageLabel`, `poster`, `tags`, `isPublished`, `createdAt`, and `updatedAt`. `tags` contains localized slugs of direct tags. Filters also consider inherited video tags through `series_tag_aggregated`.

`pagination` contains `page`, `limit`, `total`, and `pages`. No matches return `data: []`, `total: 0`, `pages: 0`. A page beyond the total returns an empty list while preserving the actual total.

Filtering uses a correlated distinct-tag-count subquery without grouping the main query. `PaginationService` clones QueryBuilder and uses Doctrine Paginator with `fetchJoinCollection: false` and output walkers. Do not assume this supports every future collection fetch-join query; verify cardinality when reusing it.

The personal home catalog uses a separate endpoint, `GET /api/me/catalog`. It additionally enforces a published season and the user's NC-17 preference. Administrative access is not filtered by that personal opt-in.

## Creation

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

Direct title is required by `CreateSeriesDTO` (3–255 characters), even with `translations`. Direct description: up to 2000 characters. `poster` accepts a URL or null. `isPublished` starts false; `tags` and `translations` start as empty lists.

Omitted or null `ageRating` is saved as **13 (PG-13)**. Allowed values are 0, 7, 13, 17, and 18; others return 400.

Tags must already exist. Creation compares the number found with the number supplied: send unique identifiers, one per tag; duplicates can return 400. Tags are not implicitly created.

## Partial update

```http
PATCH /api/series/123?locale=es
Content-Type: application/json
```

```json
{"poster": null, "tags": [], "ageRating": 13}
```

| Field | Omitted | null | Supplied value |
| --- | --- | --- | --- |
| poster | Preserves | Removes artwork | Replaces with a valid URL |
| ageRating | Preserves | Preserves | Replaces if valid |
| isPublished | Preserves | Preserves | Updates boolean |
| tags | Preserves | Preserves | Replaces direct tags; [] clears them |
| description | Preserves | Clears this language's description | Updates description |

A supplied direct title must have 3–255 characters. Direct PATCH description allows up to 1000 characters under `UpdateSeriesDTO`; the translation service allows descriptions up to 2000 in `translations` entries. This existing difference is documented without changing validation.

PATCH deduplicates identical `tags` values and resolves all tags before changing relationships. A missing tag returns 400 without saving changes. Do not treat a code and slug of the same tag as different tags: deduplication compares strings, not identities.

Direct text applies to the requested locale; `translations` updates several languages. A new translation requires a title and is not copied from another language. `translations` must be a list and cannot be null. Omitted slugs are preserved or generated during creation. See [regionalization](regionalization.md).

## Tags and transactions

Creation/updates save the show and relationships and rebuild aggregates within `wrapInTransaction`. Aggregation combines direct tags and video tags. Removing a direct tag does not remove one still inherited from a video.

If rebuilding fails, the transaction rolls back: shows, translations, direct relationships, and aggregates cannot remain partially saved. A controlled aggregation failure was checked with HTTP 500; removing it restored 200 for both operations.

## Confirmation and deletion

1. The administrator requests `GET /api/series/{id}/deletion-preview?locale=es`.
2. The frontend displays `data.confirmationMessage` as text and offers confirm/cancel.
3. Only after confirmation does it send `DELETE /api/series/{id}` and update navigation/lists.

Preview returns `id`, `title`, `locale`, `resolvedLocale`, `seasonCount`, `videoCount`, and `confirmationMessage`. It includes empty seasons and unpublished content, modifies nothing, and uses `Cache-Control: private, no-store`. Counts are a snapshot, not a lock or mandatory DELETE token.

The message uses Spanish/English ICU catalogs with pluralization. `resolvedLocale` describes the title's language, not necessarily the message's. The envelope uses the interface language. See [adding a language](regionalization.md#add-another-language).

Endpoint deletion removes dependent seasons, videos, translations, tracks, tag relationships, progress, and per-video preferences. Users and shared tags survive. There is no independent Continue watching table: removing progress removes reusable references. Recreating a show creates new entities and identifiers.

Cascade behavior combines Doctrine/orphanRemoval relationships and database constraints. This guarantee belongs to the endpoint, not direct SQL DELETE. The original contract revision treated physical-file deletion and frontend confirmation integration as separate work. Current deferred media retirement is documented in [sources and tracks](media.md#retirement-and-scope-boundaries) and [video deletion](videos.md#moves-and-deletion).

## Reference files

- `symfony/config/routes/streaming_app/series.yaml`
- `symfony/src/Controller/Series/SeriesController.php`
- `symfony/src/DTO/Series/CreateSeriesDTO.php` and `UpdateSeriesDTO.php`
- `symfony/src/Service/PaginationService.php`
- `symfony/src/Service/SeriesTagAggregatorService.php`
- `symfony/src/Service/SeriesResponseTransformer.php`
- `symfony/src/Service/ContentTranslationService.php`
- `symfony/translations/series_deletion+intl-icu.{es,en}.yaml`
