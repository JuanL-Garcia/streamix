<?php

declare(strict_types = 1);

namespace App\DTO\Playback;

use App\Exception\ApiException;

final readonly class SavePlaybackProgressDTO
{
    private function __construct(
        public string $sourcePublicId,
        public int $sequence,
        public int $positionSeconds,
        public bool $completed,
        public bool $endSession,
        public array $preferences,
    ){
        // ...
    }

    public static function fromArray(array $data): self {
        $allowed = [
            'sourcePublicId',
            'sequence',
            'positionSeconds',
            'completed',
            'endSession',
            'audioTrackId',
            'subtitleTrackId',
            'subtitlesEnabled',
        ];

        if(array_diff(array_keys($data), $allowed) !== []){
            throw new ApiException(400, 'playback.invalid_fields');
        }

        $sourcePublicId = $data['sourcePublicId'] ?? null;

        if(!is_string($sourcePublicId) ||
           preg_match(
                '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/i', 
                $sourcePublicId
            ) !== 1
        ){
            throw new ApiException(400, 'playback.invalid_uuid');
        }

        $sequence = $data['sequence'] ?? null;

        // Entero seguro para javascript y para BIGINT de MySQL.
        if(!is_int($sequence) || $sequence < 1 || $sequence > 9_007_199_254_740_991){
            throw new ApiException(400, 'playback.invalid_sequence');
        }

        $position = $data['positionSeconds'] ?? null;

        if(!is_int($position) || $position < 0 || $position > 2_147_483_647){
            throw new ApiException(400, 'playback.invalid_position');
        }

        if(!is_bool($data['completed'] ?? null)){
            throw new ApiException(400, 'playback.invalid_boolean');
        }

        if(array_key_exists('endSession', $data) && !is_bool($data['endSession'])){
            throw new ApiException(400, 'playback.invalid_boolean');
        }

        $preferences = [];

        foreach(['audioTrackId', 'subtitleTrackId'] as $field){
            if(!array_key_exists($field, $data)){
                continue;
            }

            $value = $data[$field];

            if($value !== null && (!is_int($value) || $value < 1 || $value > 2_147_483_647)){
                throw new ApiException(400, 'playback.invalid_track');
            }

            $preferences[$field] = $value;
        }

        if(array_key_exists('subtitlesEnabled', $data)){
            if(!is_bool($data['subtitlesEnabled'])){
                throw new ApiException(400, 'playback.invalid_boolean');
            }

            $preferences['subtitlesEnabled'] = $data['subtitlesEnabled'];
        }

        return new self(
            strtolower($sourcePublicId),
            $sequence,
            $position,
            $data['completed'],
            $data['endSession'] ?? false,
            $preferences
        );
    }
}