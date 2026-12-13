**Language / Idioma:** [English](media.md) · [Español](../../operations/media.md)

# Operating media processing

[Installation guide](../../../README.en.md) · [Sources and tracks](../api/media.md) · [Progress](../api/playback.md)

## Storage and configuration

The root `.env` defines `MEDIA_STORAGE_PATH`, the host folder mounted at `/var/media`. It must exist and allow writes by UID/GID `1000:1000`. `media-init` creates `uploads`, `originals`, `work`, and `playback`. Follow the [main guide](../../../README.en.md#3-choose-the-storage-folder). Existing files enter the catalog through application uploads.

Services use MEDIA_UPLOADS_DIR, MEDIA_ORIGINALS_DIR, MEDIA_PLAYBACK_DIR, and MEDIA_WORK_DIR to separate uploads, originals, outputs, and temporary work. PHP and processing workers must share storage and permissions. FFmpeg and ffprobe are installed in the PHP image; processing uses time limits and managed paths.

Docker Compose reads the root .env. Symfony uses environment variables and symfony/.env with local overrides. Real secrets must stay out of commits:

- The hub's MERCURE_PUBLISHER_JWT_KEY must match Symfony's MERCURE_JWT_SECRET.
- The hub's MERCURE_SUBSCRIBER_JWT_KEY must match MERCURE_SUBSCRIBER_JWT_SECRET received by PHP.
- MERCURE_URL=http://mercure/.well-known/mercure is the internal address.
- MERCURE_PUBLIC_URL=http://localhost:5173/.well-known/mercure uses the Nginx proxy for cookie-based subscription. When accessing through Vite, use the frontend-origin address described in the installation guide.

Nginx exposes /.well-known/mercure without buffering or caching and resolves mercure through Docker DNS. The hub validated in the original tests was Mercure 0.23.2; check compatibility before updating its image.

## Queues and workers

| Component | Function |
| --- | --- |
| Redis / media_probe | ffprobe analysis transport |
| Redis / media_process | Extraction, preparation, and cleanup |
| outbox-worker | Delivers committed events to Messenger or Mercure |
| media-worker | Analysis consumer defined in Compose |
| media-process-worker | Persistent extraction, conversion, and cleanup consumer |
| app:media-jobs:recover | Recovers expired media claims |

Both media_probe and media_process transports have options.lazy=true. A Redis outage therefore does not prevent constructing OutboxDispatcher; send failures can be recorded as pending and retried. MySQL remains the source of truth for progress.

From the project root:

```bash
docker compose up -d

docker compose exec php php bin/console messenger:setup-transports media_probe
docker compose exec php php bin/console messenger:setup-transports media_process
docker compose exec php php bin/console messenger:setup-transports failed

docker compose --profile media up -d
```

setup-transports accepts one transport per invocation.

Compose includes a persistent `media-process-worker` with its own Redis consumer name and debugging disabled. Use a different name for an additional foreground consumer:

```bash
docker compose exec -e MESSENGER_CONSUMER_NAME=media-process-manual php \
  php -d memory_limit=256M bin/console messenger:consume media_process \
  --no-debug --time-limit=3600 --memory-limit=192M -vv
```

A foreground consumer exits when its terminal closes or limits are reached; it is not a persistent service. Do not assume media-worker consumes both queues: inspect its Compose command. Every concurrent Redis consumer needs its own name.

outbox-worker runs app:outbox:dispatch in watch mode. For a manual batch:

```bash
docker compose exec php php bin/console app:outbox:dispatch --limit=20 --no-debug
```

The persistent service uses `APP_DEBUG=0` and `--no-debug`. Doctrine debugging retains queries and traces in memory; an endless polling loop can exhaust memory even with no pending events. PHP limits and process renewal after one hour or 10,000 events remain in place. After Compose changes, apply configuration with `docker compose up -d --no-deps outbox-worker`; `restart` alone does not update the container command or environment.

## Analysis and recovery

```bash
docker compose exec php php bin/console app:video-source:probe "$SOURCE_ID"
docker compose exec php php bin/console app:video-source:probe "$SOURCE_ID" --force
docker compose exec php php bin/console app:media-jobs:recover
```

--force requests a new analysis; it does not immediately make the original playable. recover handles running jobs with expired claims. Periodic execution must be configured explicitly; no installed scheduler is assumed.

Outbox states are pending/processing/delivered/failed, with expiring claims and delayed retries for transient errors. Invalid payloads become failed. delivered means destination acceptance, not that a device displayed an event or a media job finished.

MediaJob separates extract_audio, prepare_video, prepare_audio, prepare_subtitle, and cleanup_source. It stores attempts, generation, retry availability, and results. Outputs are published only after verification.

## Migrations

- Version20260929000000: sources, tracks, progress, sessions, and outbox persistence.
- Version20261005000000: media_job.
- Version20261005000001: processing_generation and retry availability/index.

For a new installation, follow [schema initialization](../../../README.en.md#8-create-the-schema-from-scratch). If media_job was previously created manually, verify schema equivalence before marking the corresponding migration executed.

```bash
docker compose exec php php bin/console doctrine:migrations:status
docker compose exec php php bin/console doctrine:schema:validate
docker compose exec php php bin/console doctrine:schema:validate --env=test
docker compose exec php php bin/console lint:container
```

Do not substitute schema:update --force for this procedure.

## Diagnostics

- SSE 502: inspect docker compose ps and nginx/mercure logs. A missing publisher JWT key prevents hub startup.
- Restarting outbox-worker: check environment variables, including MEDIA_PROCESS_DSN.
- 409 when creating a session: verify a ready active source and its output.
- Pending events: inspect status, attempts, available_at, and last_error in outbox_event.
- Pending tracks: inspect the media_process consumer and media_job state.
- After configuration changes, restart/recreate the corresponding workers to load new values.

## Automatic storage retention

The `media` profile includes `media-maintenance`. It runs `app:media:prune --watch` at startup and every 24 hours. It is independent of analysis/conversion workers and releases its MySQL connection while waiting to avoid expired connections.

Rules:

- After successful processing is committed, remove its `work/{source}/{job}` directories. Retain successful records for history/deduplication.
- Clean only sources without `pending`, `running`, or `retry` jobs and without recorded claims/leases. A nonblocking exclusive lock also protects processes still working after lease expiration.
- Keep extracted audio while incomplete preparation needs it, including the retry window for a recent failure.
- Terminal failures: keep for at least 24 hours after `finished_at`. The next eligible sweep removes working files, playback outputs without a published reference, and finally the `media_job` record. A failure with no finish timestamp is not considered expired.
- Do not prune `cleanup_source`: it holds authorization/keys needed to finish retirement. Failed cleanup requires recovery rather than record removal.
- Preserve originals, original subtitles, sources, videos, tracks, posters, thumbnails, and published outputs. Explicit content retirement still uses `cleanup_source`.
- A failed cleanup keeps its record and is logged for retry. Some temporary files may have been deleted already; retry is idempotent. Cleanup failure does not turn a committed conversion into a failed conversion.

The manual retry window ends when the failed record is pruned. `pending/running/retry` jobs do not expire under this policy. Busy sources are postponed; cleanup retries when their processes finish or at the next sweep. Depending on sweep timing, failures are usually removed 24–48 hours after completion, provided no dependencies or active jobs remain.

Inspect without deleting files or records:

```bash
docker compose exec -e APP_CACHE_DIR=/tmp/streamix-maintenance-inspect php php bin/console app:media:prune --dry-run --no-debug
```

Enable maintenance alone without restarting existing workers:

```bash
docker compose up -d --build --no-deps media-maintenance
docker compose logs --tail=30 media-maintenance
```

The command can also run once without `--watch` under an external scheduler; both mechanisms are not needed together. `--dry-run` acquires coordination locks but deletes no data.

`APP_CACHE_DIR=/tmp/streamix-maintenance-cache` isolates the service cache from active workers' caches. Do not clear those caches or interrupt a conversion to enable maintenance. Loaded workers retain code until normal renewal; daily maintenance also picks up their completed work. Recreate only `media-maintenance` when deploying its new code.

Paths and bind mounts must match in PHP, workers, and maintenance. Cleanup rejects overlapping roots, symlinks, and directories outside the source/job UUID pair. On Windows volumes it uses complete filename lists (`scandir`) before deletion because bind-mount directory iterators can miss entries.

See [retention tests — Spanish](../../testing/media-retention.md).
