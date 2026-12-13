<?php
declare(strict_types = 1);

namespace App\Service;

use App\Exception\ApiException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class MediaDeliveryStorage
{
    public function __construct(
        #[Autowire(env: 'MEDIA_PLAYBACK_DIR')]
        private readonly string $playbackDirectory,
    ){}

    /**
     * @return array{path: string, contentType: string}
     */
    public function resolve(
        string $sourcePublicId,
        string $storageKey,
        string $operation,
        string $outputId,
        string $filename,
    ): array {
        $parts = $this->parts($sourcePublicId, $storageKey, $operation);

        if($parts[2] !== strtolower($outputId)){
            throw new ApiException(404, 'error.not_found');
        }

        $allowed = $operation === 'subtitle' ?
                   $filename === 'track.vtt' : 
                   preg_match(
                        '/\A(?:index\.m3u8|segment_[0-9]{6,}\.ts)\z/',
                        $filename
                   ) === 1;
        
        if(!$allowed){
            throw new ApiException(404, 'error.not_found');
        }

        $configuredRoot = rtrim($this->playbackDirectory, '/');

        if($configuredRoot === '' || is_link($configuredRoot)){
            throw new ApiException(503, 'media_delivery.storage_unavailable');
        }

        $root = realpath($configuredRoot);

        if($root === false || !is_dir($root) || !is_readable($root)){
            throw new ApiException(503, 'media_delivery.storage_unavailable');
        }

        // Ignorar el nombre recibido dentro de storageKey:
        // usamos únicamente su directorio verificado
        $relativeParts = [ ...array_slice($parts, 0, 4), $filename];

        $path = rtrim($root, '/');

        foreach($relativeParts as $part){
            $path .= '/'.$part;

            // No seguir enlaces simbólicos ni normalizar escapes.
            if(is_link($path) || realpath($path) !== $path){
                throw new ApiException(404, 'error.not_found');
            }
        }

        if(!is_file($path) || !is_readable($path)){
            throw new ApiException(404, 'error.not_found');
        }

        $contentType = match(pathinfo($filename, PATHINFO_EXTENSION)){
            'm3u8'  => 'application/vnd.apple.mpegurl',
            'ts'    => 'video/mp2t',
            'vtt'   => 'text/vtt; charset=UTF-8',
            default => throw new ApiException(404, 'error.not_found'),
        };

        return ['path' => $path, 'contentType' => $contentType];
    }

    public function outputId(
        string $sourcePublicId,
        string $storageKey,
        string $operation
    ): string {
        return $this->parts($sourcePublicId, $storageKey, $operation)[2];
    }

    /**
     * Valida el formato que produce MediaJobProcessor.
     * 
     * @return list>string>
     */
    private function parts(
        string $sourcePublicId,
        string $storageKey,
        string $operation
    ){
        if(!in_array($operation, ['video', 'audio', 'subtitle'], true)){
            throw new \LogicException('Unsupported delivery operation.');
        }

        $parts = explode('/', $storageKey);

        if(count($parts) !== 5){
            throw new ApiException(404, 'error.not_found');
        }

        foreach(array_slice($parts, 0, 3) as $uuid){
            if(
                preg_match(
                    '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/',
                    $uuid
                ) !== 1
            ){
                throw new ApiException(404, 'error.not_found');
            }
        }

        $entry = $operation === 'subtitle' ? 'track.vtt' : 'index.m3u8';

        if($parts[0] !== strtolower($sourcePublicId) ||
           $parts[3] !== $operation ||
           $parts[4] !== $entry
        ){
            throw new ApiException(404, 'error.not_found');
        }

        return $parts;
    }
}