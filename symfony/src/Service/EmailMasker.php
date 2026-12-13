<?php

declare(strict_types = 1);

namespace App\Service;

final class EmailMasker
{
    public function mask(string $email): string {
        $separator = strrpos($email, '@');

        if($separator === false){
            return '***@***';
        }

        $local = substr($email, 0, $separator);
        $domain = substr($email, $separator + 1);

        $localLength = mb_strlen($local, 'UTF-8');

        $maskedLocal = match(true){
            $localLength >= 9 => mb_substr($local, 0, 3, 'UTF-8'). '***'. mb_substr($local, -3, null, 'UTF-8'),
            $localLength >= 5 => mb_substr($local, 0, 1, 'UTF-8'). '***'. mb_substr($local, -1, null, 'UTF-8'),
            $localLength >= 2 => mb_substr($local, 0, 1, 'UTF-8'). '***',
            default => '***',
        };

        $dot = strpos($domain, '.');

        if($dot === false){
            return $maskedLocal . '@***';
        }

        $provider = substr($domain, 0, $dot);
        $suffix = substr($domain, $dot);

        $providerLength = mb_strlen($provider, 'UTF-8');

        // Mostrar como máximo tres caracteres y ocultar el menos uno
        $visibleLength = min(3, max(0, $providerLength - 1));
        $maskedProvider = mb_substr($provider, 0, $visibleLength, 'UTF-8'). '***';

        return $maskedLocal . '@' . $maskedProvider . $suffix;
    }
}
