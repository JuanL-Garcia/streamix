<?php

namespace App\Exception;

/**
 * UnauthorizedException es una clase de excepción personalizada que extiende ApiException.
 * Se utiliza para representar errores de autenticación no autorizada en la API, permitiendo incluir un mensaje de error traducido específico para este tipo de error.
 * Esta clase facilita la generación de respuestas JSON estandarizadas para errores de autenticación no autorizada en el ApiExceptionSubscriber, proporcionando una estructura consistente para este tipo de errores.
 */
class UnauthorizedException extends ApiException
{     
    /**
     * Constructor de la UnauthorizedException.
     * @param string $messageKey Clave del mensaje para traducción, que se utilizará para obtener el mensaje localizado. Por defecto, se utiliza 'error.unauthorized'.
     */
    public function __construct(string $messageKey = 'error.unauthorized')
    {
        parent::__construct(401, $messageKey);
    }
}