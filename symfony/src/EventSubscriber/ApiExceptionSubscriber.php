<?php

namespace App\EventSubscriber;

use App\Exception\ApiException;
use App\Service\ApiResponseService;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\DBAL\Exception\DriverException;
use Lexik\Bundle\JWTAuthenticationBundle\Exception\InvalidTokenException;
use Lexik\Bundle\JWTAuthenticationBundle\Exception\ExpiredTokenException;
use Lexik\Bundle\JWTAuthenticationBundle\Exception\MissingTokenException;
use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Security\Core\Exception\AccessDeniedException;
use Symfony\Component\Security\Core\Exception\AuthenticationException;
use Symfony\Component\Validator\Exception\ValidationFailedException;

/**
 * Suscriptor que registra excepciones y genera respuestas JSON estandarizadas y traducidas para la API.
 * Prioriza los conflictos específicos de temporadas sobre los duplicados genéricos de la BD.
 */
class ApiExceptionSubscriber implements EventSubscriberInterface
{
    /**
     * Recibe el logger y el servicio encargado de construir las respuestas HTTP.
     * @param LoggerInterface $logger
     * @param ApiResponseService $apiResponse
     */
    public function __construct(
        private LoggerInterface $logger,
        private ApiResponseService $apiResponse
    ) {}

    /**
     * Agrupa las infracciones de validación por campo para incluirlas en la respuesta JSON.
     * @param mixed $violations
     * @return array
     */
    private function formatValidationErrors($violations): array
    {
        $errors = [];

        foreach ($violations as $violation) {
            $field = str_replace(['[', ']'], '', $violation->getPropertyPath());
            $errors[$field][] = $violation->getMessage();
        }

        return $errors;
    }

    /**
     * Convierte excepciones HTTP conocidas en respuestas de la API; los códigos no contemplados producen 500.
     * @param HttpExceptionInterface $exception
     * @return \Symfony\Component\HttpFoundation\JsonResponse
     */
    private function handleHttpException(HttpExceptionInterface $exception)
    {
        return match ($exception->getStatusCode()) {
            400 => $this->apiResponse->badRequest(),
            401 => $this->apiResponse->unauthorized(),
            403 => $this->apiResponse->forbidden(),
            404 => $this->apiResponse->notFound(),
            default => $this->apiResponse->serverError(),
        };
    }

    /**
     * Registra el error y selecciona la respuesta según su tipo, sin exponer el mensaje SQL al cliente.
     * Los conflictos de temporadas producen 409 con una clave específica antes de evaluar duplicados genéricos.
     * @param ExceptionEvent $event
     * @return void
     */
    public function onKernelException(ExceptionEvent $event): void
    {
        $exception = $event->getThrowable();

        // 🔥 LOG
        $context = [
            'message' => $exception->getMessage(),
            'class'   => get_class($exception),
            'file'    => $exception->getFile(),
            'line'    => $exception->getLine(),
        ];

        if ($_ENV['APP_ENV'] === 'dev') {
            $context['trace'] = $exception->getTraceAsString();
        }

        $this->logger->error('API Exception', $context);

        //$seasonConflictKey = $this->seasonConflictKey($exception);
        $contentConflictKey = $this->contentConflictKey($exception);

        // 🔥 RESPUESTA
        $response = match (true) {

            // CUSTOM EXCEPTIONS
            $exception instanceof ApiException =>
                $this->apiResponse->fromApiException($exception),

            // VALIDATION
            $exception instanceof ValidationFailedException =>
                $this->apiResponse->validationError(
                    $this->formatValidationErrors($exception->getViolations())
                ),


            // Conflictos específicos de temporadas.
            //$seasonConflictKey !== null =>
            //    $this->apiResponse->conflict($seasonConflictKey),
            
            // Conflictor específicos de temporadas y videos.
            $contentConflictKey !== null =>
                $this->apiResponse->conflict($contentConflictKey),

            // Resto de restricciones únicas.
            $exception instanceof UniqueConstraintViolationException =>
                $this->apiResponse->conflict('error.duplicate'),

            // JWT
            $exception instanceof MissingTokenException =>
                $this->apiResponse->unauthorized('error.jwt.missing'),

            $exception instanceof ExpiredTokenException =>
                $this->apiResponse->unauthorized('error.jwt.expired'),

            $exception instanceof InvalidTokenException =>
                $this->apiResponse->unauthorized('error.jwt.invalid'),

            // AUTH
            $exception instanceof AuthenticationException =>
                $this->apiResponse->unauthorized(),

            // ACCESS
            $exception instanceof AccessDeniedException =>
                $this->apiResponse->forbidden(),

            // NOT FOUND
            $exception instanceof NotFoundHttpException =>
                $this->apiResponse->notFound(),

            // HTTP
            $exception instanceof HttpExceptionInterface =>
                $this->handleHttpException($exception),

            // DEFAULT
            default =>
                $this->apiResponse->serverError(),
        };

        $event->setResponse($response);
    }

    /**
     * Declara el evento kernel.exception y el método encargado de procesarlo.
     * @return array
     */
    public static function getSubscribedEvents(): array
    {
        return [
            'kernel.exception' => 'onKernelException'
        ];
    }

    /**
     * Reconoce errores MySQL 1062 y 1761 con SQLSTATE 23000 y extrae el índice afectado.
     * Devuelve la clave traducible de nombre, número, slug o idioma duplicado; null para errores ajenos.
     * @param \Throwable $exception
     * @return ?string
     */
    //private function seasonConflictKey(\Throwable $exception): ?string
    private function contentConflictKey(\Throwable $exception): ?string
    {
        if (!$exception instanceof DriverException) {
            return null;
        }

        if (
            $exception->getSQLState() !== '23000' ||
            !in_array((int) $exception->getCode(), [1062, 1761], true)
        ) {
            return null;
        }

        // Usar el mensaje del driver para identificar el índice concreto.
        $message = $exception->getPrevious()?->getMessage()
            ?? $exception->getMessage();

        if (
            !preg_match(
                "/\\b(?:for key|key) ['`]([^'`]+)['`]\\s*$/i",
                $message,
                $matches
            )
        ) {
            return null;
        }

        // MySQL puede devolver "tabla.indice" o solo "indice".
        $parts = explode('.', $matches[1]);
        $constraint = end($parts);

        return match ($constraint) {
            /*
            'uniq_season_series_number' =>
                'season_conflict.number',

            'uniq_season_name_series_locale' =>
                'season_conflict.name',

            'uniq_season_translation_slug_locale' =>
                'season_conflict.slug',

            'uniq_season_translation_locale' =>
                'season_conflict.translation',
            */
            
            'uniq_season_series_number' =>
                'season_conflict.number',

            'uniq_season_name_series_locale' =>
                'season_conflict.name',

            'uniq_season_translation_slug_locale' =>
                'season_conflict.slug',

            'uniq_season_translation_locale' =>
                'season_conflict.translation',

            'uniq_video_season_episode' =>
                'video_conflict.number',

            'uniq_video_translation_slug_locale' =>
                'video_conflict.slug',

            'uniq_video_translation_locale' =>
                'video_conflict.translation',

            default => null,
        };
    }
}
