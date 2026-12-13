**Language / Idioma:** [English](media.md) · [Español](../../api/media.md)

# Video sources and track administration

[Installation guide](../../../README.en.md) · [Videos](videos.md) · [Operations](../operations/media.md) · [Validation — Spanish](../../testing/media-playback.md)

## Scope

A video is a catalog record. VideoSource represents a version of its original file and has its own UUID. Uploading an original does not make it immediately playable: analysis, processing, and verification come first. video.current_source_id references the active source.

All routes below require JWT and ROLE_ADMIN, including ROLE_SUPER_USER through inheritance.

| Method | Route | Success |
| --- | --- | --- |
| POST | /api/videos/public/{publicId}/sources | 201 |
| GET | /api/video-sources/{sourcePublicId}/tracks | 200 |
| PATCH | /api/video-sources/{sourcePublicId}/tracks/{trackId} | 200 |
| POST | /api/video-sources/{sourcePublicId}/subtitles | 201 |

This group has no independent source DELETE route. Retirement is integrated with content deletion.

## Upload an original

Send multipart/form-data with a file field. The DTO limits originals to 20 GiB; Nginx/PHP must also accept the upload. Do not manually set Content-Type in curl: curl generates the boundary.

```bash
curl --request POST \
  "http://localhost/api/videos/public/$VIDEO_ID/sources" \
  --header "Authorization: Bearer $TOKEN" \
  --form "file=@/path/to/original.mp4"
```

The response includes publicId, videoPublicId, version, status, originalFilename, sizeBytes, sha256, and createdAt. Version assignment is locked; the file uses a managed storage key rather than a client-selected path. The record and video_source.probe_requested event commit in the same transaction.

Storage compensates for failures before commit. If the commit outcome is ambiguous, the file is retained to avoid deleting a potentially registered original. MySQL and the filesystem do not form a distributed transaction.

## Analysis and processing

1. The outbox sends ProbeVideoSource to media_probe.
2. The handler claims work using claimToken/lockedUntil and runs ffprobe outside the transaction.
3. VideoSourceAnalysis saves duration, format, streams, codecs, language, and characteristics. Unknown duration does not automatically replace an existing duration.
4. Tracks synchronize by source and stream index while preserving IDs and manual corrections.
5. MediaJob records durable extraction/preparation jobs sent to media_process.
6. FFmpeg generates outputs, which are verified before publication and marking tracks ready.
7. An eligible source becomes active once its required jobs and tracks are prepared. A job for an old original cannot reactivate that version over a replacement.

Claims, generations, and short transactions protect against duplicates, expired workers, and stale results. Heavy processing runs outside transactions.

## Correct track metadata

```json
{
  "locale": "en",
  "label": "English stereo",
  "isDefault": true,
  "isForced": false
}
```

PATCH this object to a track within its source. Omitted fields keep their values. Corrections are recorded in metadataOverrides; detected fields are stored separately to preserve analysis results. Track and source must belong to the same video.

The administrative list can show pending tracks and errors. Playback selection and representation filter by availability and source; they must not offer pending, retired, or other-version tracks.

## External subtitles

```bash
curl --request POST \
  "http://localhost/api/video-sources/$SOURCE_ID/subtitles" \
  --header "Authorization: Bearer $TOKEN" \
  --form "file=@/path/episode.es.srt" \
  --form "locale=es" \
  --form "label=Español" \
  --form "isDefault=false" \
  --form "isForced=false"
```

Nonempty UTF-8 SRT and VTT files up to 5 MiB are accepted. Null bytes and invalid basic structures are rejected. Multipart booleans accept true/false and 1/0. Initial validation does not replace processing-time checks. An accepted upload can still have processingStatus=pending.

## Retirement and scope boundaries

VideoSourceRetirement coordinates database retirement and cleanup_source creation. Cleanup jobs survive content deletion because media_job retains identifiers without video/source foreign keys. Physical cleanup happens after commit and can be retried; a deletion response does not guarantee completion.

The original source-administration implementation treated the final player, a master manifest combining video/audio variants, and authorized file delivery as separate work. The current beta includes an integrated HLS player; see the [main guide](../../../README.en.md#catalog-and-playback) and [playback contract](playback.md) rather than interpreting that original scope boundary as a current feature list. Translated catalog text does not imply that the file has audio in those languages.
