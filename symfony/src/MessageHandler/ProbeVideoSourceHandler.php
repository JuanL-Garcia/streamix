<?php

declare(strict_types=1);

namespace App\MessageHandler;

use App\Exception\FfprobeException;
use App\Message\ProbeVideoSource;
use App\Service\FfprobeService;
use App\Service\MediaPlaybackStorage;
use App\Service\VideoSourceAnalysis;
use Doctrine\DBAL\Connection;
use Symfony\Component\Messenger\Attribute\AsMessageHandler;
use Symfony\Component\Messenger\Exception\UnrecoverableMessageHandlingException;

#[AsMessageHandler(fromTransport: 'media_probe')]
final class ProbeVideoSourceHandler
{
    private const UUID_PATTERN = '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-'
                                .'[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/D';

    public function __construct(
        private readonly Connection $connection, 
        private readonly FfprobeService $ffprobe,
        private readonly VideoSourceAnalysis $analysis,
        private readonly MediaPlaybackStorage $playbackStorage,
    ){

    }

    public function __invoke(ProbeVideoSource $message): void {
        $this->playbackStorage->withSourceLock(
            strtolower($message->sourcePublicId),
            false,
            fn() => $this->handle($message)
        );
    }

    private function handle(ProbeVideoSource $message): void {
        /**
         * No debe existir una transacción que envuelva todo el handler.
         * De lo contrario, ffprobe se ejecutaría con la transacción abierta.
         */
        if($this->connection->getTransactionNestingLevel() !== 0){
            throw new \LogicException('ProbeVideoSourceHandler must run outside a transaction.');
        }

        $publicId =strtolower($message->sourcePublicId);

        if(preg_match(self::UUID_PATTERN, $publicId) !== 1){
            throw new UnrecoverableMessageHandlingException('probe.invalid_source_id');
        }

        $claim = $this->claim($publicId);

        /**
         * Una fuente eliminada o ya analizada no necesita trabajo.
         * Retornar permite que Messenger confirme el mensaje.
         */
        if($claim === null){
            return;
        }

        /**
         * Esta parte se ejecuta fuera de cualquier transacción.
         * VideoSourceAnalysis prepara y guarda el resultado después.
         */
        try{

            $metadata = $this->ffprobe->probe($claim['storageKey']);
        
        } catch(\Throwable $exception){
            $reason = $exception instanceof FfprobeException ? $exception->reason : 'probe.unexpected_error';

            $failureSaved = $this->saveFailure($publicId, $claim['token'], $reason);

            /**
             * No declarar un error definitivo usando el resultado
             * de un worker que ya perdió su reclamo.
             */
            if(!$failureSaved){
                throw new \RuntimeException('probe.claim_lost', 0, $exception);
            }

            /**
             * Estos resultados no mejorarán repitiendo inmediatamente
             * el análisis del mismo original
             */
            if($exception instanceof FfprobeException && 
               in_array($exception->reason,
                    [
                        'probe.no_video', 
                        'probe.invalid_json', 
                        'probe.invalid_result', 
                        'probe.output_limit',
                    ], 
                    true
                )
            ){
                throw new UnrecoverableMessageHandlingException($reason, 0, $exception);
            }

            /**
             * Los demás errores utilizan los reintentos limitados
             * configurados en messenger.yaml
             */
            throw $exception;
        }

        /**
         * Guardar queda fuera del catch anterior
         * 
         * Si el commit produce un error de conexión ambiguo, no queremos
         * convertir un resultado que pudo haberse guardado en un fallo.
         * Messenger volverá a entregar el mensaje y claim() revisará
         * el estado persistido.
         */
        $saved = $this->analysis->save(
            $publicId,
            $claim['token'],
            $metadata
        );

        if(!$saved){
            throw new \RuntimeException('probe.claim_lost');
        }
    }

    /**
     * @return array{token: string, storageKey: string} | null
     */
    private function claim(string $publicId): ?array {
        return $this->connection->transactional(
            function(Connection $db) use ($publicId): ?array {
                /**
                 * FOR UPDATE serializa los reclamos de esta fuente.
                 * El reloj utilizado es el de MySQL.
                 */
                $source = $db->fetchAssociative(
                    <<<'SQL'
                    SELECT
                        status,
                        storage_key,
                        probe_metadata,
                        CASE
                            WHEN locked_until > CURRENT_TIMESTAMP THEN 1
                            ELSE 0
                        END AS lease_active
                    FROM video_source
                    WHERE public_id = :publicId
                    FOR UPDATE
                    SQL,
                    ['publicId' => $publicId]
                );

                if($source === false){
                    return null;
                }

                /**
                 * Idempotencia: una entrega duplicada no vuelve
                 * a analizar ni modifica un resultado terminado
                 */
                if($source['status'] === 'probed'){
                    $previousMetadata = json_decode(
                        $source['probe_metadata'] ?? '{}',
                        true,
                        64,
                        JSON_THROW_ON_ERROR
                    );

                    // Las fuentes del punto 4 aún necesitan sincronizar pistas.
                    if(is_array($previousMetadata) &&
                       ($previousMetadata['analysisVersion'] ?? 0) >= 1
                    ){
                        return null;
                    }
                }

                if(!in_array($source['status'], 
                             ['uploaded', 'probing', 'probe_failed', 'probed'], 
                             true)
                ){
                    throw new UnrecoverableMessageHandlingException('probe.invalid_source_status');
                }

                /**
                 * No confirmar silenciosamente un mensaje cuyo trabajo
                 * todavía pertenece a otro worker: lo dejamos reintentar
                 */
                if((int) $source['lease_active'] === 1){
                    throw new \RuntimeException('probe.source_busy');
                }

                $token = $this->newClaimToken();
                $db->executeStatement(
                    <<<'SQL'
                    UPDATE video_source
                    SET
                        status = 'probing',
                        claim_token = :token,
                        locked_until = DATE_ADD(
                            CURRENT_TIMESTAMP,
                            INTERVAL 300 SECOND
                        ),
                        attempts = attempts + 1,
                        error_code = NULL,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE public_id = :publicId
                    SQL,
                    [
                        'token'    => $token,
                        'publicId' => $publicId
                    ]
                );

                return ['token' => $token, 'storageKey' =>(string) $source['storage_key']];
            }
        );
    }

    private function saveFailure(
        string $publicId,
        string $token,
        string $reason,
    ): bool {
        return $this->connection->transactional(
            function (Connection $db) use (
                $publicId,
                $token,
                $reason
            ): bool {
                $affected = $db->executeStatement(
                    <<<'SQL'
                    UPDATE video_source
                    SET
                        status = 'probe_failed',
                        error_code = :reason,
                        claim_token = NULL,
                        locked_until = NULL,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE
                        public_id = :publicId
                        AND status = 'probing'
                        AND claim_token = :token
                        AND locked_until > CURRENT_TIMESTAMP
                    SQL,
                    [
                        'reason' => $reason,
                        'publicId' => $publicId,
                        'token' => $token,
                    ]
                );

                return $affected === 1;
            }
        );
    }

    private function newClaimToken(): string
    {
        $bytes = random_bytes(16);

        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);

        $hex = bin2hex($bytes);

        return substr($hex, 0, 8).'-'
            .substr($hex, 8, 4).'-'
            .substr($hex, 12, 4).'-'
            .substr($hex, 16, 4).'-'
            .substr($hex, 20, 12);
    }
}