<?php

/** Exige pares de tiempos coherentes, dentro de la duración y sin solapar intro y créditos. */

namespace App\Service;

use App\Entity\Video;
use App\Exception\ApiException;

final class VideoMarkers
{
    public function apply(Video $video, array $payload, ?int $duration = null): void
    {
        $values = [];
        foreach (['introStart', 'introEnd', 'creditsStart', 'creditsEnd'] as $field) {
            $value = array_key_exists($field, $payload)
                ? $payload[$field]
                : $video->{'get' . ucfirst($field)}();
            if ($value !== null && (!is_int($value) || $value < 0 || $value > 2147483647)) {
                throw new ApiException(422, 'error.validation', [
                    $field => 'Use whole seconds greater than or equal to zero.',
                ]);
            }
            $values[$field] = $value;
        }
        // Cada segmento debe tener ambos extremos y terminar después de su inicio.
        foreach (['intro', 'credits'] as $part) {
            $start = $values[$part . 'Start'];
            $end = $values[$part . 'End'];
            if (($start === null) !== ($end === null) || ($start !== null && $end <= $start)) {
                throw new ApiException(422, 'error.validation', [
                    $part . 'End' => 'Provide both times; end must be after start.',
                ]);
            }
            $maximum = $duration ?? $video->getDuration();
            if ($end !== null && $maximum > 0 && $end > $maximum) {
                throw new ApiException(422, 'error.validation', [
                    $part . 'End' => 'Time exceeds video duration.',
                ]);
            }
        }
        // Los créditos no pueden comenzar dentro del intervalo reservado para la intro.
        if (
            $values['introEnd'] !== null &&
            $values['creditsStart'] !== null &&
            $values['creditsStart'] < $values['introEnd']
        ) {
            throw new ApiException(422, 'error.validation', [
                'creditsStart' => 'Credits must follow the intro.',
            ]);
        }
        $video
            ->setIntroStart($values['introStart'])
            ->setIntroEnd($values['introEnd'])
            ->setCreditStart($values['creditsStart'])
            ->setCreditsEnd($values['creditsEnd']);
    }
}
