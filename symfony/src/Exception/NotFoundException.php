<?php

namespace App\Exception;

/**
 * NotFoundException es una clase de excepción personalizada que extiende ApiException.
 * Se utiliza para representar errores de recurso no encontrado en la API, permitiendo incluir un mensaje de error traducido específico para este tipo de error.
 * Esta clase facilita la generación de respuestas JSON estandarizadas para errores de recurso no encontrado en el ApiExceptionSubscriber, proporcionando una estructura consistente para este tipo de errores.
 */
class NotFoundException extends ApiException
{
    /**
     * Constructor de la NotFoundException.
     * @param string $messageKey Clave del mensaje para traducción, que se utilizará para obtener el mensaje localizado. Por defecto, se utiliza 'error.not_found'.
     */
    public function __construct(string $messageKey = 'error.not_found')
    {
        parent::__construct(404, $messageKey);
    }
}