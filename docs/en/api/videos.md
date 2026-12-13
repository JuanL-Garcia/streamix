**Language / Idioma:** [English](videos.md) · [Español](../../api/videos.md)

# Videos API

[Installation guide](../../../README.en.md) · [Tests — Spanish](../../testing/videos.md) · [Regionalization](regionalization.md)

## Routes and permissions

All routes require JWT. ROLE_SUPER_USER inherits ROLE_ADMIN. “public” identifies a public UUID, not anonymous access.

| Method and route | Access | Success |
| --- | --- | ---: |
| GET /api/videos | Authenticated | 200 |
| GET /api/videos/{id} | Authenticated | 200 |
| GET /api/videos/public/{publicId} | Authenticated | 200 |
| POST /api/videos | Administrator | 200 |
| PATCH /api/videos/{id} | Administrator | 200 |
| DELETE /api/videos/{id} | Administrator | 200 |

Without authentication: 401. Writes by regular users: 403. Regular users only see videos whose season **and** show are published. Nonexistent/invisible details return 404; administrators can inspect unpublished content. Videos have no independent publication flag.

The public lookup accepts hyphenated UUID v4, including uppercase input normalized to lowercase. Invalid/unknown UUID: 404. Updates and deletion still use numeric IDs.

## Listing and representation

GET /api/videos accepts optional seasonId, page (1), limit (10), and locale. All three numeric parameters must be positive integers representable by PHP, without signs, decimals, spaces, or leading zeroes. Arrays, empty values, and invalid values return 400. No functional maximum limit is configured; that does not imply support for arbitrarily large page/limit combinations.

Order: episodeNumber ASC, then id ASC. seasonId with no visible matches returns an empty list and total 0. Search, direct show filtering, and configurable sorting are absent. The envelope includes code, message, timestamp, data, and pagination (page, limit, total, pages).

Representation includes id, publicId, title, description, slug, locale, resolvedLocale, availableLocales, seasonId, filepath, duration, episodeNumber, thumbnail, tracks, selectedTracks, createdAt, and updatedAt. locale selects catalog text, not audio/subtitle preferences.

## Creation

POST /api/videos?locale=es with Authorization: Bearer and Content-Type: application/json:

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

seasonId must exist (404 otherwise); episodeNumber must be positive and unique in that season; duration must be an integer of at least zero, in seconds. Direct title is required, nonempty, and at most 255 characters; description up to 2000. filepath is required, at most 500 characters, and nonempty after trim. Normalization only validates: it does not trim the stored value. Optional thumbnail allows up to 500 characters and is currently not validated as a URL.

This endpoint records a path; it does not upload files, check existence, or transcode. UUID and slugs are generated automatically. DTOs do not accept publicId changes.

## PATCH and translations

Omitted fields retain their values. null for seasonId, episodeNumber, filepath, or duration preserves the value. thumbnail:null clears artwork; description:null clears this language's description. title:null is rejected. A valid explicit slug replaces the slug; slug:null preserves an existing slug or permits generation when missing.

translations must be a list; null and repeated locales return 400. A new translation needs a title. Languages normalize (EN → en, en_GB → en-gb); direct text is applied before translations entries. Catalog changes do not alter playback preferences.

## UUIDs and slugs

Video.publicId is UUID v4 generated at entity construction, stored as CHAR(36), NOT NULL and UNIQUE, without a setter. It is independent of location and translations. The API looks up metadata by UUID; the frontend chooses the player URL.

VideoTranslationService generates:

```text
{showTitle}-{seasonNumber}-{episodeNumber}-{locale}
Dr-House-1-1-es
Dr-House-1-1-en
```

The show title follows the requested language and fallback; without a usable title it uses Series-{id}. Normalization uses ASCII/hyphens while preserving case. The episode title is not included. If a candidate is occupied within the language, -{publicId} is appended. Only the show-title prefix is trimmed to fit 255 characters, preserving number, language, and UUID.

Priority: explicit slug → existing slug → generation. Renaming a show/video, renumbering, or moving does not regenerate existing slugs. A new translation uses the current location. Slug redirects are not implemented.

A prior collision query does not replace the unique index: simultaneous requests can end in 409. There is no automatic retry after failed flush. Concurrent scenarios were outside the original test coverage.

## Conflicts and migrations

| Constraint | HTTP 409 key |
| --- | --- |
| Episode number already used in a season | video_conflict.number |
| Slug already used in a language | video_conflict.slug |
| Duplicate database translation | video_conflict.translation |

Messages use interface language, which may differ from catalog locale. Duplicate payload locales are rejected earlier with 400. Titles may repeat; only season/number is unique.

- Version20260928000000: unique public_id; assigns UUID v4 to existing videos.
- Version20260928000001: uniq_video_season_episode on season_id and episode_number. Aborts on duplicates without deleting or renumbering records.

MySQL commits DDL implicitly: back up first and avoid concurrent writes. UUID down removes public identifiers; do not use it when links must be retained. Do not substitute schema:update --force for migrations.

## Moves and deletion

A PATCH that changes the parent show saves the move and rebuilds both shows' aggregates in a transaction. Moving between seasons of the same show does not rebuild aggregates. UUID, existing slugs, tracks, progress, preferences, and video tags are preserved. Conflicts/failures roll back the whole operation.

DELETE removes video, translations, tracks, progress, preferences, and video_tag relationships through Doctrine mappings/cascades. It does not delete users, season, show, or Tag entities. It rebuilds series_tag_aggregated, preserving direct tags and those inherited from other videos. Deletion and rebuilding share a transaction; failures roll back database changes. A second DELETE returns 404.

Deletion integrates VideoSourceRetirement to schedule deferred physical cleanup of originals and outputs. cleanup_source jobs survive content deletion and run after commit; the response does not imply completed physical cleanup. There is no dedicated video deletion preview. Success is 200 without data; querying a deleted numeric ID or UUID returns 404.

## Sources and playback

Uploads, tracks, and preparation are documented in [sources and tracks](media.md). Playback selection offers only available tracks belonging to the corresponding source. Recording filepath through CRUD does not create a ready source.

Multi-device sessions, progress, and Mercure: [contract](playback.md).

## Validation

The complete suite recorded **20 tests and 630 checks without warnings or failures** on September 29, 2026. Coverage and limits remain in [video tests — Spanish](../../testing/videos.md).
