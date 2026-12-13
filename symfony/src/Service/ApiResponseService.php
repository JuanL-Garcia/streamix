<?php

namespace App\Service;

use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * ApiResponseService es un servicio que proporciona métodos para generar respuestas JSON estandarizadas para la API.
 * Utiliza el TranslatorInterface para traducir los mensajes de respuesta según las claves proporcionadas.
 * Este servicio centraliza la lógica de formateo de respuestas, facilitando la consistencia y reutilización en toda la aplicación.
 */
class ApiResponseService
{
    /** Constructor del ApiResponseService.
     * @param TranslatorInterface $translator Servicio de traducción para traducir los mensajes de respuesta.
     */
    public function __construct(private TranslatorInterface $translator) {}

    /**
     * Método privado que construye la respuesta JSON estandarizada.
     * @param int $status Código de estado HTTP de la respuesta.
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @param array $params Parámetros opcionales para la traducción del mensaje.
     * @param mixed $data Datos opcionales a incluir en la respuesta.
     * @param array $errors Errores opcionales a incluir en la respuesta.
     * @param array|null $pagination Información de paginación opcional a incluir en la respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con el formato definido.
     */
    private function baseResponse(
        int $status,
        string $messageKey,
        array $params = [],
        mixed $data = null,
        array $errors = [],
        array $pagination = null
    ): JsonResponse {
        $response = [
            'code' => $status,
            'message' => $this->translator->trans($messageKey, $params),
            'timestamp' => (new \DateTimeImmutable())->format('c'),
        ];

        if ($data !== null) $response['data'] = $data;
        if (!empty($errors)) $response['errors'] = $errors;
        if ($pagination !== null) $response['pagination'] = $pagination;

        return new JsonResponse($response, $status);
    }

    /** Método para generar una respuesta JSON a partir de una excepción personalizada ApiException.
     * Este método extrae la información relevante de la excepción y llama a baseResponse para construir la respuesta JSON estandarizada.
     * @param \App\Exception\ApiException $exception Excepción personalizada que contiene información sobre el error ocurrido.
     * @return JsonResponse Respuesta JSON estandarizada basada en la información de la excepción.
     */
    public function fromApiException(\App\Exception\ApiException $exception): JsonResponse
    {
        return $this->baseResponse(
            $exception->getStatusCode(),
            $exception->getMessageKey(),
            [],
            null,
            $exception->getErrors()
        );
    }

    /** Métodos públicos para generar respuestas específicas según el tipo de resultado esperado.
     * Cada método llama a baseResponse con los parámetros adecuados para construir la respuesta JSON estandarizada.
     * Estos métodos facilitan la generación de respuestas consistentes en toda la aplicación, mejorando la mantenibilidad y claridad del código.
     * @param mixed $data Datos opcionales a incluir en la respuesta (para métodos como ok).
      * @param string $messageKey Clave para traducir el mensaje de respuesta.
      * @param array|null $pagination Información de paginación opcional a incluir en la respuesta (para métodos como ok).
      * @return JsonResponse Respuesta JSON estandarizada según el tipo de resultado esperado.
     */
    public function ok($data = null, string $messageKey = 'success.ok', $pagination = null)
    {
        return $this->baseResponse(200, $messageKey, [], $data, [], $pagination);
    }

    /** Método para generar una respuesta JSON con código de estado 201 (Created).
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 201 y mensaje traducido.
     */
    public function created(string $messageKey = 'success.created', mixed $data = null)
    {
        return $this->baseResponse(
            201, 
            $messageKey, 
            [], 
            $data
        );
    }

    /** Método para generar una respuesta JSON con código de estado 204 (No Content).
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 204 y mensaje traducido.
     */
    public function badRequest(string $messageKey = 'error.bad_request', array $errors = [])
    {
        return $this->baseResponse(400, $messageKey, [], null, $errors);
    }

    /** Método para generar una respuesta JSON con código de estado 401 (Unauthorized).
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 401 y mensaje traducido.
     */
    public function unauthorized(string $messageKey = 'error.unauthorized')
    {
        return $this->baseResponse(401, $messageKey);
    }

    /** Método para generar una respuesta JSON con código de estado 403 (Forbidden).
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 403 y mensaje traducido.
     */
    public function forbidden(string $messageKey = 'error.forbidden')
    {
        return $this->baseResponse(403, $messageKey);
    }

    /** Método para generar una respuesta JSON con código de estado 404 (Not Found).
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 404 y mensaje traducido.
     */
    public function notFound(string $messageKey = 'error.not_found')
    {
        return $this->baseResponse(404, $messageKey);
    }

    /** Método para generar una respuesta JSON con código de estado 409 (Conflict).
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 409 y mensaje traducido.
     */
    public function conflict(string $messageKey = 'error.conflict')
    {
        return $this->baseResponse(409, $messageKey);
    }

    /** Método para generar una respuesta JSON con código de estado 422 (Unprocessable Entity) para errores de validación.
     * @param array $errors Arreglo de errores de validación a incluir en la respuesta.
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 422, mensaje traducido y detalles de los errores de validación.
     */
    public function validationError(array $errors, string $messageKey = 'error.validation')
    {
        return $this->baseResponse(422, $messageKey, [], null, $errors);
    }

    /** Método para generar una respuesta JSON con código de estado 500 (Internal Server Error).
     * @param string $messageKey Clave para traducir el mensaje de respuesta.
     * @return JsonResponse Respuesta JSON estandarizada con código 500 y mensaje traducido.
     */
    public function serverError(string $messageKey = 'error.server')
    {
        return $this->baseResponse(500, $messageKey);
    }
}