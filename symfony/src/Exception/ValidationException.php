<?php

namespace App\Exception;

/**
 * ValidationException es una clase de excepción personalizada que extiende ApiException.
 * Se utiliza específicamente para representar errores de validación en la API, permitiendo incluir una lista de errores de validación adicionales.
 * Esta clase facilita la generación de respuestas JSON estandarizadas para errores de validación en el ApiExceptionSubscriber, proporcionando una estructura consistente para este tipo de errores.
 */
class ValidationException extends ApiException
{
    /**
     * Constructor de la ValidationException.
     * @param array $errors Lista de errores de validación adicionales a incluir en la respuesta, como detalles de los campos que no pasaron la validación.
     */
    public function __construct(array $errors = [])
    {
        parent::__construct(422, 'error.validation', $errors);
    }
}