<?php

declare(strict_types = 1);

namespace App\DTO\Videos;

use App\Exception\ApiException;
use App\Service\TranslationLocale;

/**
 * Clase DTO para actualizar un VideoTrack.
 * tiene un constructor privado y un método estático fromArray para crear una instancia a partir de un array.
 * Valida los campos permitidos y sus valores antes de crear la instancia.
 */
final readonly class UpdateVideoTrackDTO
{
    private function __construct(public array $changes,)
    {
        // ...
    }

    /**
     * Crea una instancia de UpdateVideoTrackDTO a partir de un array de datos.
     * Valida los campos permitidos y sus valores antes de crear la instancia.
     * @param array $data Array de datos para actualizar el VideoTrack.
     * @return self Instancia de UpdateVideoTrackDTO con los cambios validados.
     */
    public static function fromArray(array $data): self {
        $allowed = ['locale', 'label', 'isDefault', 'isForced'];

        if($data === [] || array_diff(array_keys($data), $allowed) != []){
            throw new ApiException(400, 'video_track.invalid_fields');
        }

        $changes = [];

        foreach($data as $field => $value){
            if($field === 'locale'){
                if(!is_string($value)){
                    throw new ApiException(400, 'video_track.invalid_locale');
                }

                try{
                    $changes[$field] = TranslationLocale::normalize($value);
                } catch(\InvalidArgumentException){
                    throw new ApiException(400, 'video_track.invalid_locale');
                }

                continue;
            }

            if($field === 'label'){
                if(!is_string($value) || !mb_check_encoding($value, 'UTF-8')){
                    throw new ApiException(400, 'video_track.invalid_label');
                }

                $value = trim($value);

                if(preg_match('/\S/u', $value) !== 1 || 
                   mb_strlen($value, 'UTF-8') > 120 || 
                   preg_match('/[\x00-\x1F\x7F]/u', $value) === 1
                ){
                    throw new ApiException(400, 'video_track.invalid_label');
                }

                $changes[$field] = $value;

                continue;
            }

            if(!is_bool($value)){
                throw new ApiException(400, 'video_track.invalid_boolean');
            }

            $changes[$field] = $value;
        }
        return new self($changes);
    }
}