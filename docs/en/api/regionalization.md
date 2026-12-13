**Language / Idioma:** [English](regionalization.md) · [Español](../../api/regionalization.md)

# Language-based regionalization

Implemented September 19, 2026; documentation reviewed September 26, 2026. Scope: languages, without country/territory availability rules. Posters, thumbnails, age ratings, and video files remain shared.

## Model

- series_translation: title, description, and slug per language.
- tag_translation: name and slug per language.
- season_translation: name, description, and slug per language.
- video_translation: title, description, and slug per language.
- One translation per entity/language; slug unique per language within each type.
- tag.code is required and unique, independently of translated names.
- Removed fields: series.title/description, tag.name/slug, season.name/description, and video.title/description.
- Language codes up to 35 characters, normalized to lowercase with hyphens.

## Interface and playback

user.language was renamed to user.interface_locale while preserving values. APP_DEFAULT_LOCALE configures the default language, currently es. The interface uses the authenticated user's preference. For anonymous requests, Accept-Language negotiates configured languages (es, en); without that header, it uses the default. Adding interface languages also requires their message catalogs.

Catalog text uses ?locale=... when provided, otherwise the interface language. This parameter does not change preferences or audio/subtitle selection. Playback uses per-video preferences, then user audio/subtitle preferences (variant and base), then the default track, then the first available track.

GET /api/me exposes preferences.interfaceLocale, preferredAudioLocale, preferredSubtitleLocale, and subtitlesEnabled. PATCH /api/me/preferences accepts these independently:

```json
{"interfaceLocale":"es","preferredAudioLocale":"ja","preferredSubtitleLocale":"es","subtitlesEnabled":true}
```

Audio and subtitle languages accept null for default selection. Registration accepts interfaceLocale; language remains a compatible input alias.

## Fallback

Exact match → broader variants → default language and its broader variants → first translation ordered by language code. Without translations, the result is null. Example: en-GB → en → es.

Responses include locale (requested), resolvedLocale (used), and availableLocales. Sorting shows by title or tags by name follows the same rule. Show/tag searches still examine all translations.

## Endpoints

| Resource | List/create | Read/update/delete |
| --- | --- | --- |
| Shows | GET/POST /api/series | GET/PATCH/DELETE /api/series/{id} |
| Tags | GET/POST /api/tags | GET/PATCH/DELETE /api/tags/{id} |
| Seasons | GET/POST /api/seasons | GET/PATCH/DELETE /api/seasons/{id} |
| Videos | GET/POST /api/videos | GET/PATCH/DELETE /api/videos/{id} |

Writes require ROLE_ADMIN or higher. Reads require authentication. Seasons accept seriesId; videos accept seasonId; both accept page and limit. Regular users only see published seasons within published shows and their videos.

POST /api/seasons?locale=es example:

```json
{"seriesId":1,"seasonNumber":1,"name":"Primera temporada","isPublished":true,"translations":[{"locale":"en","name":"First season"}]}
```

POST /api/videos?locale=es example:

```json
{"seasonId":1,"episodeNumber":1,"title":"El inicio","filepath":"/media/episode-1/master.m3u8","duration":1440,"translations":[{"locale":"en","title":"The beginning"}]}
```

PATCH accepts direct text for the requested locale or a translations list. Omitted fields are preserved; description:null removes only that description. A new translation needs a title/name and is not copied from another language. Updates preserve slugs unless explicitly changed; creation generates them when omitted. Duplicate slugs per language conflict. Invalid or repeated locales in translations produce 400.

## Migration and verification

Version20260919000000 creates missing translations, copies historical text into es, preserves existing translations, renames the interface-language field, and removes duplicate columns. It aborts before schema changes if old show/tag text differs from Spanish translations; those cases require reconciliation. It also reconciles earlier index/type differences with Doctrine.

MySQL makes implicit commits during schema changes, so a prior backup is required. The down method does not delete translations. Rolling back requires restoring both backup and earlier code.

Recorded validation:

- Migration and schema in an isolated copy.
- A second copy with historical season/video data: exact text, image, file, and preference comparisons.
- Initial PHPUnit validation: 9 tests, 97 checks.
- Last complete run recorded after adding deletion preview: 10 tests, 184 checks. See the [test record — Spanish](../../testing/series.md).
- Container, YAML, and local schema validation.
- Applied to streaming after a backup under symfony/var/backups, ignored by Git.

## Show deletion preview

GET /api/series/{id}/deletion-preview requires JWT and ROLE_ADMIN or ROLE_SUPER_USER. It deletes no data. DELETE /api/series/{id} retains its contract and should be sent only after administrator confirmation in the frontend.

Optional locale selects the title and confirmation-message language. When omitted, the user's interface language is used independently of audio/subtitles. ICU catalogs in the series_deletion domain include Spanish and English with plural handling. Symfony fallback applies to other language variants.

The response preserves code, message, timestamp, and data. data contains id, title, locale, resolvedLocale, seasonCount, videoCount, and confirmationMessage. resolvedLocale indicates the title language. The envelope's general message retains the interface language.

All seasons and videos are counted, published or not, independently of pagination. Empty seasons are counted correctly. Cache-Control: private, no-store. Counts are a query-time snapshot, not a lock against later changes. Render confirmationMessage as text rather than HTML.

Responses: 200 for administrators, 401 without authentication, 403 for regular users, 404 for a nonexistent show, 400 for malformed locale.

## Add another language

1. Create content `translations` identified by `locale`. The database supports more languages without per-language columns or tables.
2. Add interface message catalogs and `translations/series_deletion+intl-icu.<locale>.yaml` with `untitled` and `confirmation`. Keep `title`, `seasonCount`, and `videoCount` parameters and adapt ICU pluralization.
3. Add the locale to `LocaleSubscriber`'s `supportedLocales` in `config/services.yaml` for `Accept-Language` negotiation. Change `APP_DEFAULT_LOCALE` only if a different global default is desired.
4. Verify messages, fallback, plurals, and independent playback preferences. There is no automatic translation; missing catalogs use configured fallback.

## Show contract and evidence

Creation, updates, tags, default age rating, and cascading deletion are detailed in the [Shows API](series.md). Automated/manual checks, including rollback after aggregation failures, remain in [show tests — Spanish](../../testing/series.md).

## Season deletion preview

GET /api/seasons/{id}/deletion-preview returns localized season/show names, video count, and ICU confirmation. See the [contract](seasons.md). The complete suite after adding this coverage recorded 11 tests and 311 checks.

## Season constraints and slugs

Version20260926000000 guarantees a unique number per show and unique normalized name per show/language. New slugs combine show title and season name; existing slugs survive renaming and moving. Conflicts return translated 409 responses. See the [contract](seasons.md) and [tests — Spanish](../../testing/seasons.md). Last recorded suite: 13 tests, 389 checks.

## Video UUIDs and slugs

Videos expose language-independent publicId. New slugs follow showTitle-seasonNumber-episodeNumber-locale, preserve case, and append the UUID on collision. Existing slugs remain stable after renaming or moving. See the [Videos API](videos.md) and [permanent regressions — Spanish](../../testing/videos.md).
