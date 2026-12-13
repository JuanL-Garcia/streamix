<?php

namespace App\Exception;

use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * ApiException es una clase de excepción personalizada que extiende HttpException.
 * Se utiliza para representar errores específicos de la API, permitiendo incluir un mensaje de error traducido y una lista de errores adicionales.
 * Esta clase facilita la generación de respuestas JSON estandarizadas en el ApiExceptionSubscriber, proporcionando una estructura consistente para los errores de la API.
 */
class ApiException extends HttpException
{
    /**
     * Constructor de la ApiException.
     * @param int $statusCode Código de estado HTTP para la respuesta de error.
     * @param string $messageKey Clave del mensaje para traducción, que se utilizará para obtener el mensaje localizado.
     * @param array $errors Lista de errores adicionales a incluir en la respuesta, como detalles de validación.
     * @param array $headers Encabezados HTTP adicionales para la respuesta.
     * @param \Throwable|null $previous Excepción previa para encadenamiento de excepciones.
     */
    public function __construct(
        int $statusCode,
        string $messageKey,
        protected array $errors = [],
        array $headers = [],
        \Throwable $previous = null
    ) {
        parent::__construct($statusCode, $messageKey, $previous, $headers);
    }

    /**
     * Método para obtener la clave del mensaje de error, que se utilizará para la traducción en el ApiResponseService.
     * @return string Clave del mensaje de error para traducción.
     */
    public function getMessageKey(): string
    {
        return $this->getMessage();
    }
    
    /**
     * Método para obtener la lista de errores adicionales, como detalles de validación, que se incluirán en la respuesta JSON.
     * @return array Lista de errores adicionales.
     */
    public function getErrors(): array
    {
        return $this->errors;
    }
}