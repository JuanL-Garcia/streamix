<?php

declare(strict_types=1);

namespace App\DTO\Videos;

use App\Exception\ApiException;
use Symfony\Component\HttpFoundation\File\UploadedFile;

final readonly class CreateExternalSubtitleDTO
{
    private function __construct(
        public UploadedFile $file,
        public UpdateVideoTrackDTO $metadata,
        public string $codec,
    ) {
    }

    public static function fromUpload(
        mixed $file,
        array $fields,
    ): self {
        if (!$file instanceof UploadedFile) {
            throw new ApiException(400, 'video_track.file_required');
        }

        if (!$file->isValid()) {
            $status = in_array(
                $file->getError(),
                [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE],
                true
            ) ? 413 : 400;

            throw new ApiException($status, 'video_track.invalid_file');
        }

        $size = $file->getSize();

        if ($size === false || $size === 0 || $size > 5 * 1024 * 1024) {
            throw new ApiException(400, 'video_track.invalid_file');
        }

        $extension = strtolower($file->getClientOriginalExtension());

        if (!in_array($extension, ['srt', 'vtt'], true)) {
            throw new ApiException(400, 'video_track.invalid_file');
        }

        $content = file_get_contents($file->getPathname());

        if (
            $content === false
            || !mb_check_encoding($content, 'UTF-8')
            || str_contains($content, "\0")
        ) {
            throw new ApiException(400, 'video_track.invalid_file');
        }

        $content = preg_replace('/^\xEF\xBB\xBF/', '', $content);
        $content = str_replace(["\r\n", "\r"], "\n", $content);

        // Comprobación básica. La validación completa vendrá al procesarlo.
        $looksValid = $extension === 'vtt'
            ? preg_match('/\AWEBVTT(?:[ \t][^\n]*)?(?:\n|\z)/', $content) === 1
            : preg_match(
                '/^\d{2,}:\d{2}:\d{2},\d{3}[ \t]+-->[ \t]+'
                .'\d{2,}:\d{2}:\d{2},\d{3}/m',
                $content
            ) === 1;

        if (!$looksValid) {
            throw new ApiException(400, 'video_track.invalid_file');
        }

        if (!isset($fields['locale'], $fields['label'])) {
            throw new ApiException(400, 'video_track.invalid_fields');
        }

        // En multipart los booleanos llegan como strings.
        foreach (['isDefault', 'isForced'] as $field) {
            if (!array_key_exists($field, $fields)) {
                $fields[$field] = false;
                continue;
            }

            $fields[$field] = match ($fields[$field]) {
                'true', '1' => true,
                'false', '0' => false,
                default => throw new ApiException(
                    400,
                    'video_track.invalid_boolean'
                ),
            };
        }

        return new self(
            $file,
            UpdateVideoTrackDTO::fromArray($fields),
            $extension === 'srt' ? 'subrip' : 'webvtt',
        );
    }
}