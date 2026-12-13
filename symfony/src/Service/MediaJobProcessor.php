<?php

declare(strict_types = 1);

namespace App\Service;

use App\DTO\Media\MediaJobClaim;

final class MediaJobProcessor
{
    public function __construct(
        private readonly FfmpegService $ffmpeg,
        private readonly MediaOutputVerifier $verifier,
        private readonly MediaWorkStorage $work,
        private readonly MediaPlaybackStorage $playback,
        private readonly VideoSourceStorage $originals,
        private readonly HlsOutputInspector $hlsInspector,
        private readonly ?VideoThumbnail $thumbnails = null,
    ) {
    }

    public function process(
        MediaJobClaim $claim,
        callable $heartbeat,
    ): array {
        if ($claim->stage === 'cleanup_source') {
            $keys = $claim->input['originalStorageKeys'] ?? null;

            if (!is_array($keys)) {
                throw new \DomainException('media.invalid_cleanup_input');
            }

            $this->playback->purgeSource(
                $claim->sourcePublicId,
                $keys,
                $heartbeat
            );

            return ['deleted' => true];
        }

        // Los formatos de imagen requieren OCR: omitirlos sin bloquear video/audio.
        if ($claim->stage === 'prepare_subtitle'
            && !in_array($claim->input['codec'] ?? '',
                ($claim->input['origin'] ?? '') === 'external'
                    ? ['subrip', 'webvtt'] : MediaJobRetry::SUBTITLE_CODECS, true)
        ) {
            $heartbeat();
            return ['warningCode' => 'media.subtitle_codec_unsupported'];
        }

        $operation = match ($claim->stage) {
            'extract_audio' => 'extract-audio',
            'prepare_video' => 'video',
            'prepare_audio' => 'audio',
            'prepare_subtitle' => 'subtitle',
            default => throw new \DomainException('media.invalid_stage'),
        };

        $output = $this->work->reserve(
            $claim->sourcePublicId,
            $claim->jobPublicId,
            $claim->token,
            $operation
        );

        if ($claim->stage === 'prepare_audio') {
            $input = $this->playback->workFile(
                $claim->input['extractedStorageKey']
            );
        } else {
            $input = $this->originals->resolveOriginalPath(
                $claim->input['sourceStorageKey']
            );
        }

        $heartbeat();

        switch ($claim->stage) {
            case 'extract_audio':
                $this->ffmpeg->extractAudio(
                    $input,
                    $claim->input['streamIndex'],
                    $output['path'],
                    $heartbeat
                );

                $this->verifier->verifyExtractedAudio(
                    $output['path'],
                    $heartbeat
                );

                return [
                    'extractedStorageKey' => $output['key'].'/audio.mka',
                ];

            case 'prepare_video':
                $this->ffmpeg->prepareVideo(
                    $input,
                    $claim->input['streamIndex'],
                    $output['path'],
                    $heartbeat
                );
                break;

            case 'prepare_audio':
                $this->ffmpeg->prepareAudio(
                    $input,
                    $output['path'],
                    $heartbeat
                );
                break;

            case 'prepare_subtitle':
                if ($claim->input['origin'] === 'external') {
                    $this->ffmpeg->prepareExternalSubtitle(
                        $input,
                        $claim->input['codec'],
                        $output['path'],
                        $heartbeat
                    );
                } else {
                    $this->ffmpeg->prepareEmbeddedSubtitle(
                        $input,
                        $claim->input['streamIndex'],
                        $claim->input['codec'],
                        $output['path'],
                        $heartbeat
                    );
                }
                break;
        }

        $heartbeat();

        $heartbeat(['phase' => 'publishing']);
        $published = $this->playback->publishDirectory($output['key'], $heartbeat);
        
        /*
        // Verificar la copia que se utilizará para reproducción.
        if ($claim->stage === 'prepare_subtitle') {
            $this->verifier->verifyWebVtt(
                $published['path'],
                $heartbeat
            );

            return [
                'playbackStorageKey' => $published['key'].'/track.vtt',
                'outputCodec' => 'webvtt',
            ];
        }

        $video = $claim->stage === 'prepare_video';

        $verified = $this->verifier->verifyHls(
            $published['path'],
            $video ? 'video' : 'audio',
            $video ? 'h264' : 'aac',
            $heartbeat
        );

        if ($video) {
            $expected = $claim->input['expectedDuration'] ?? null;

            if (
                is_numeric($expected)
                && (float) $expected > 0
                && abs(
                    $verified['durationSeconds'] - (float) $expected
                ) > max(2.0, (float) $expected * 0.01)
            ) {
                throw new \RuntimeException(
                    'media.output_duration_mismatch'
                );
            }
        }
        

        return [
            ...$verified,
            'playbackStorageKey' => $published['key'].'/index.m3u8',
        ];*/

        $type = match($claim->stage){
            'prepare_video'    => 'video',
            'prepare_audio'    => 'audio',
            'prepare_subtitle' => 'subtitle',
            default            => throw new \DomainException('media.invalid_stage'),
        };

        $heartbeat(['phase' => 'verifying']);
        $verified = $this->hlsInspector->inspect(
            $published['path'],
            $type,
            $claim->input,
            $heartbeat
        );

        if($type === 'video'){
            $expected = $claim->input['expectedDuration'] ?? null;

            if(
                is_numeric($expected) && 
                (float)$expected > 0 && 
                abs(
                    $verified['durationSeconds'] - (float)$expected
                ) > max(2.0, (float)$expected * 0.01)
            ){
                throw new \RuntimeException('media.output_duration_mismatch');
            }
        }

        if ($type === 'video') {
            $this->thumbnails?->generate($claim->sourcePublicId, $heartbeat);
        }

        $filename = $type === 'subtitle' ? 'track.vtt' : 'index.m3u8';

        return [
            ...$verified,
            'playbackStorageKey' => $published['key'].'/'.$filename,
        ];
    }
}
