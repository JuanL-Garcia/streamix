<?php

declare(strict_types = 1);

namespace App\DTO\Playback;

use App\Exception\ApiException;

final readonly class CreatePlaybackSessionDTO
{
    private function __construct(public string $videoPublicId, public string $deviceId,){
        // ...
    }

    public static function fromArray(array $data): self {
        if(array_diff(array_keys($data), ['videoPublicId', 'deviceId']) !== []) {
            throw new ApiException(400, 'playback.invalid_fields');
        }

        $videoPublicId = $data['videoPublicId'] ?? null;
        $deviceId = $data['deviceId'] ?? null;

        if(!is_string($videoPublicId) || 
           preg_match(
                '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/i', 
                $videoPublicId
            ) !== 1
        ){
            throw new ApiException(400, 'playback.invalid_uuid');
        }

        if(!is_string($deviceId) ||
           preg_match('/\A[a-zA-Z0-9._:-]{1,128}\z/', $deviceId) !== 1
        ){
            throw new ApiException(400, 'playback.invalid_device');
        }

        return new self(strtolower($videoPublicId), $deviceId);
    }
}