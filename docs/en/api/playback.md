**Language / Idioma:** [English](playback.md) · [Español](../../api/playback.md)

# Sessions, progress, and private events

[Installation guide](../../../README.en.md) · [Operations](../operations/media.md) · [Validation — Spanish](../../testing/media-playback.md)

## Routes

All require authentication. The user comes from the JWT; userId cannot be supplied to write another user's progress.

| Method | Route | Success |
| --- | --- | --- |
| POST | /api/me/playback-sessions | 201 |
| PUT | /api/me/playback-sessions/{sessionPublicId}/progress | 200 |
| GET | /api/me/videos/{videoPublicId}/progress | 200 |
| POST | /api/me/playback-subscription | 200 |

Responses use the code/message/timestamp/data envelope and private, no-store Cache-Control.

## Create a session

```json
{
  "videoPublicId": "VIDEO_UUID",
  "deviceId": "living-room-pc"
}
```

A UUID v4 and a deviceId of 1–128 alphanumeric characters or . _ : - are required. The video must be visible and have an active ready source with a registered output. An uploaded/probed original still returns 409 playback.not_ready.

The result includes sessionPublicId. Creating a session neither excludes another device nor resets its progress.

## Save progress

```json
{
  "sourcePublicId": "ACTIVE_SOURCE_UUID",
  "sequence": 1,
  "positionSeconds": 120,
  "completed": false,
  "audioTrackId": null,
  "subtitleTrackId": null,
  "subtitlesEnabled": true,
  "endSession": false
}
```

- sourcePublicId, sequence, positionSeconds, and completed are required.
- sequence is an integer from 1 to 9007199254740991, increasing within each session; gaps are allowed.
- positionSeconds is a nonnegative integer up to 2147483647, capped by known duration.
- Omitted preferences preserve valid selections; null clears an explicit selection.
- Selected tracks must be available, of the correct type, and belong to the active source.
- endSession=true saves the final position and closes that playback session.

Both devices can save. A later valid update can decrease the position: this is not a maximum-position calculation. MySQL locks serialize concurrent saves; revision expresses applied order rather than a device-supplied clock.

The transaction locks progress, validates the session and sequence, saves position/preferences, increments revision, and inserts the outbox event. Failure rolls back everything. An equal or older sequence returns applied=false and current state without incrementing revision or emitting another event. A new sequence for a closed session is rejected; resending its last save remains idempotent.

A replaced source produces 409 playback.source_changed when the client saves using its old UUID. Another user's session appears nonexistent (404).

## Read state

GET returns videoPublicId, sourcePublicId, positionSeconds, completed, revision, lastSessionPublicId, updatedAt, and preferences. revision is serialized as a decimal string. Before the first save, position is 0 and revision is "0"; this read does not require a video ready for playback.

## Mercure

POST /api/me/playback-subscription does not accept an arbitrary channel. It computes urn:user:{id}:playback for the authenticated user and sets a mercureAuthorization cookie:

- HttpOnly, SameSite=Strict, path=/.well-known/mercure.
- Secure for HTTPS requests.
- Lifetime of 300 seconds; the response indicates renewAfterSeconds=240.
- Subscribe permission only for the user's own channel, with no publish permission.

The response includes hubUrl, topic, expiresAt, and renewAfterSeconds. The client receives the actual channel and must not copy an example ID.

```bash
curl --request POST \
  "http://localhost/api/me/playback-subscription" \
  --header "Authorization: Bearer $TOKEN" \
  --cookie-jar /tmp/streaming-mercure.cookies

# Replace this with data.topic from the response:
TOPIC='urn:user:ACTUAL_ID:playback'
curl --include --no-buffer \
  --cookie /tmp/streaming-mercure.cookies \
  --get --data-urlencode "topic=$TOPIC" \
  "http://localhost/.well-known/mercure"
```

HTTP 200 and text/event-stream confirm connection opening, not event delivery. Saving progress from another terminal should produce playback.progress_updated. Events carry eventId, eventType, and data; data contains userId, progressId, sessionPublicId, sequence, sessionEnded, and state.

The outbox publishes with private=true after commit and stable ID urn:uuid:{eventId}. Ambiguous delivery can be repeated; exactly-once delivery is not promised.

## React integration

The React consumer is integrated under `frontend/src/features/playback/sync/`. `PlaybackSyncProvider` maintains one private connection per authenticated tab, shared by the player and catalog. It:

1. Compares per-video revision using BigInt, not Number.
2. Ignores events whose revision is less than or equal to the applied revision.
3. Includes revisions returned by saves.
4. Queries the API on connection opening or recovery rather than relying only on SSE history.
5. Prevents a delayed query response from replacing a higher revision.
6. Renews the cookie, reopens SSE, and closes connections/timers on logout or user changes. Returning to the tab or reconnecting the network also triggers recovery.
7. Updates Continue watching without automatically seeking the active player.

`CatalogPlayer` restores the latest revision before starting the video. Later remote updates do not change its position, pause state, or active tracks. Audio/subtitle preferences are restored when opening a video; saved IDs are database IDs validated against the descriptor, not HLS indexes.

`ProgressWriter` preserves sequence and payload when retrying ambiguous failures, coalesces unsent changes, and permits backward seeking. Closing an unchanged paused tab does not resend its position. A newer remote revision while paused discards obsolete pending saves/retries; new local interaction can save again. Exiting attempts to send only unconfirmed changes using `keepalive`; browser or network interruption can still prevent delivery.

The catalog re-queries the API on new events or reconnection, preserving backend publication and adult-content rules. Responses started before a later event are discarded. Visible information is retained if a background update fails.

See [React synchronization tests — Spanish](../../testing/playback-react-sync.md).

API logout does not instantly revoke an already issued hub JWT; its expiration and client shutdown are part of the subscription lifecycle.
