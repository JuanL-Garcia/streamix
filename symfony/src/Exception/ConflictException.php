<?php

namespace App\Exception;

/**
 * ConflictException es una clase de excepción personalizada que extiende ApiException.
 * Se utiliza para representar errores de conflicto en la API, permitiendo incluir un mensaje de error traducido específico para este tipo de error.
 * Esta clase facilita la generación de respuestas JSON estandarizadas para errores de conflicto en el ApiExceptionSubscriber, proporcionando una estructura consistente para este tipo de errores.
 */
class ConflictException extends ApiException
{
    /**
     * Constructor de la ConflictException.
     * @param string $messageKey Clave del mensaje para traducción, que se utilizará para obtener el mensaje localizado. Por defecto, se utiliza 'error.conflict'.
     */
    public function __construct(string $messageKey = 'error.conflict')
    {
        parent::__construct(409, $messageKey);
    }
}