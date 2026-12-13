**Language / Idioma:** [English](architecture.md) · [Español](../architecture.md)

# Streamix architecture and technical documentation

The [main installation guide](../../README.en.md) explains current features, infrastructure, and setup. This index collects the internal references needed to understand or modify the platform.

## Data model

Translated text is separated from shared data such as artwork, age rating, and publication. Files are organized into versioned sources and tracks. Progress and sessions belong to each user.

```mermaid
erDiagram
    USER ||--o{ USER_SESSION : maintains
    USER ||--o{ PROGRESS : stores
    USER ||--o{ PLAYBACK_SESSION : opens
    USER ||--o{ USER_VIDEO_PREFERENCE : configures
    SERIES ||--o{ SERIES_TRANSLATION : translates
    SERIES ||--o{ SEASON : contains
    SEASON ||--o{ SEASON_TRANSLATION : translates
    SEASON ||--o{ VIDEO : contains
    VIDEO ||--o{ VIDEO_TRANSLATION : translates
    VIDEO ||--o{ VIDEO_SOURCE : versions
    VIDEO_SOURCE ||--o{ VIDEO_TRACK : contains
    VIDEO ||--o{ VIDEO_TRACK : includes
    VIDEO ||--o{ PROGRESS : records
    VIDEO ||--o{ PLAYBACK_SESSION : plays
    VIDEO ||--o{ USER_VIDEO_PREFERENCE : receives
    SERIES }o--o{ TAG : classifies
    VIDEO }o--o{ TAG : classifies
    TAG ||--o{ TAG_TRANSLATION : translates
    SERIES ||--o{ SERIES_TAG_AGGREGATED : aggregates
    TAG ||--o{ SERIES_TAG_AGGREGATED : participates
```

`Tag.code` identifies a tag. Translations provide per-language name and slug. `SeriesTagAggregated` filters shows using tag associations. See the [regionalization](api/regionalization.md) and [show](api/series.md) contracts.

Age ratings use `0` for G, `7` for PG, `13` for PG-13, `17` for R, and `18` for NC-17. Personal-catalog NC-17 visibility depends on the user preference; administration manages all ratings. The personal catalog requires a published show with at least one published season.

Content follows show → season → episode. The frontend treats one season containing one episode as a movie. Uploading custom themes remains planned.

The diagram shows the main ORM relationships. `video.current_source_id` selects the active source. `media_job` and `outbox_event` retain scalar identifiers rather than ORM relationships to content, so processing and deferred cleanup can survive content deletion.

## Processing and events

The API stores content and outbox events in MySQL. `outbox-worker` delivers committed events to Messenger or Mercure. `media-worker` and `media-process-worker` consume Redis queues. `media_job` retains attempts, results, and claims.

Outputs are published after preparation is verified. `media-maintenance` removes eligible temporary work and failures under the [retention policy](operations/media.md#automatic-storage-retention).

Synchronization uses a private per-user channel and an authorization cookie. Revisions reject obsolete state. See [sources and tracks](api/media.md) and [progress](api/playback.md).

## Security and accounts

Roles are stored in `user.roles`. `ROLE_SUPER_USER` inherits administrator and user access. Registration creates `ROLE_USER`; `app:seed:initial` creates the first verified superuser if none exists.

The API authenticates through JWTs associated with sessions. See the [authentication contract](api/authentication.md), [frontend session lifecycle](frontend-session.md), [seeder guide](seeding.md), and [account-management validation — Spanish](../testing/account-management.md).

Secrets belong in ignored local configuration and RSA key files. Historic audit records are retained in their original language; they are not templates for live credentials.

## API contracts in English

Endpoint names, field names, error codes, and identifiers are preserved. Spanish response examples remain in Spanish when demonstrating the Spanish API locale. Original revision dates and validation limits are retained; some documents distinguish initial-stage scope from subsequent beta functionality.

- [Authentication and verification](api/authentication.md): registration, current user/preferences, JWT sessions, renewal, logout, verification, and contextual resend.
- [Login](api/login.md): POST /api/login validation, session issuance, responses, and flow diagram.
- [Shows](api/series.md): CRUD, permissions, tags, pagination, publication, and cascading deletion.
- [Seasons](api/seasons.md): CRUD, stable slugs, uniqueness, moves, and deletion preview.
- [Videos](api/videos.md): public UUIDs, CRUD, slugs, constraints, moves, and deferred deletion.
- [Regionalization](api/regionalization.md): content translations, interface/playback separation, fallback, and locale extension.
- [Sources and tracks](api/media.md): uploads, analysis, preparation, manual track metadata, subtitles, and retirement.
- [Playback and synchronization](api/playback.md): multi-device progress, sequence/revision handling, private Mercure subscriptions, and React recovery.

## Implementation and operations guides in English

- [Frontend foundation and current routes](frontend.md).
- [React sessions, roles, renewal, logout, and private requests](frontend-session.md).
- [React registration](frontend-registration.md).
- [Spanish/English interface architecture](i18n.md).
- [Media storage, queues, workers, diagnostics, and retention](operations/media.md).
- [Initial tags and superuser](seeding.md).

## Historical test and audit records — original Spanish

These documents remain in their original language, including their dates, counts, scenarios, and evidence. They describe specific past validations rather than certifying a current installation. They have not been translated or regenerated as part of the English documentation.

- [Account management — Spanish](../testing/account-management.md).
- [Administrative dashboard — Spanish](../testing/admin-dashboard.md).
- [Authentication — Spanish](../testing/authentication.md).
- [Background-upload preparation — Spanish](../testing/background-uploads-prepared.md).
- [Integrated bilingual access — Spanish](../testing/bilingual-access.md).
- [Content deletion — Spanish](../testing/content-deletion.md).
- [Dashboard statistics — Spanish](../testing/dashboard-statistics.md).
- [Email verification and resending — Spanish](../testing/email-verification.md).
- [Real frontend session integration — Spanish](../testing/frontend-session-real.md).
- [Original frontend validation — Spanish](../testing/frontend.md).
- [Language-provider validation — Spanish](../testing/i18n.md).
- [Daily-use beta validation — owner report, December 12, 2026 (Spanish)](../testing/real-world-beta.md).
- [Initial Streamix repository review (Spanish)](../security/streamix-initial-review.md).
- [Historical review of the previous repository (Spanish)](../security/publication-2026-12-12.md).
- [Beta clean installation validation — November 24, 2026 (Spanish)](../testing/installation-beta-2026-11-24.md).
- [Clean installation validation — Spanish](../testing/installation.md).
- [Media playback and progress — Spanish](../testing/media-playback.md).
- [Media retention — Spanish](../testing/media-retention.md).
- [Mercure/React synchronization — Spanish](../testing/playback-react-sync.md).
- [Paused-player layout — Spanish](../testing/player-pause-layout.md).
- [Processing dashboard — Spanish](../testing/processing-dashboard.md).
- [Processing progress — Spanish](../testing/processing-progress.md).
- [Processing retries — Spanish](../testing/processing-retry.md).
- [Registration — Spanish](../testing/registration.md).
- [Season-editor redesign — Spanish](../testing/season-editor-redesign.md).
- [Season API regression tests — Spanish](../testing/seasons.md).
- [Show detail screen — Spanish](../testing/series-detail.md).
- [Show-editor visual review — Spanish](../testing/series-editor-visual.md).
- [Show artwork — Spanish](../testing/series-posters.md).
- [Show translations — Spanish](../testing/series-translations.md).
- [Show API regression tests — Spanish](../testing/series.md).
- [Tag administration — Spanish](../testing/tags-admin.md).
- [User catalog and NC-17 visibility — Spanish](../testing/user-catalog.md).
- [Video-editor redesign — Spanish](../testing/video-editor-redesign.md).
- [Video editor — Spanish](../testing/video-editor.md).
- [Unified video upload — Spanish](../testing/video-upload-unified.md).
- [Video API regression tests — Spanish](../testing/videos.md).

- [Migration and regression guide — Spanish](../../symfony/docs/streaming-regressions.md).
- [Pre-publication security inventory — Spanish](../security/pre-publication-review.md).
- [History cleanup record — Spanish](../security/history-cleanup.md).

[Back to installation](../../README.en.md) · [Cambiar a español](../architecture.md)
