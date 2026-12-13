<?php

declare(strict_types = 1);

namespace App\Service;

use Doctrine\DBAL\Connection;
use Symfony\Component\Intl\Exception\MissingResourceException;
use Symfony\Component\Intl\Languages;

final class VideoSourceAnalysis
{
    public function __construct(
        private readonly Connection $connection, 
        private readonly OutboxWriter $outbox, 
        private readonly VideoTrackDefaults $defaults,
        private readonly MediaJobPlanner $jobPlanner,
    ){
        //...
    }
    
    public function save(string $sourcePublicId, string $claimToken, array $metadata,): bool {
        
        if($this->connection->getTransactionNestingLevel() !== 0){
            throw new \LogicException('VideoSourceAnalysis must start outside a transaction.');
        }

        // Normalizar las pistas antes de tomar bloqueos.
        $detectedTracks = $this->prepareTracks($metadata);

        $videoId = $this->connection->fetchOne('SELECT video_id 
                                                FROM video_source 
                                                WHERE public_id = :publicId',
                                                ['publicId' => $sourcePublicId]
        );

        if($videoId === false){
            return false;
        }

        return $this->connection->transactional(
            function(Connection $db) use (
                $sourcePublicId,
                $claimToken,
                $metadata,
                $detectedTracks,
                $videoId
            ): bool {
                /**
                 * La creación de orignales también bloquea primero el video.
                 * Esto impide insertar una nueva versión mientras decidimos
                 * si esta fuente sigue siendo la más reciente.
                 */
                $video = $db->fetchAssociative(
                    'SELECT id FROM video WHERE id = :id FOR UPDATE',
                    ['id' =>$videoId]
                );

                if($video === false){
                    return false;
                }

                $source = $db->fetchAssociative(
                    <<<'SQL'
                    SELECT id, video_id, status, claim_token, 
                        CASE
                            WHEN locked_until > CURRENT_TIMESTAMP THEN 1
                            ELSE 0
                        END AS lease_active
                    FROM video_source
                    WHERE public_id = :publicId
                    FOR UPDATE
                    SQL,
                    ['publicId' => $sourcePublicId]
                );

                if($source === false){
                    return false;
                }

                if((int)$source['video_id'] !== (int)$videoId){
                    throw new \LogicException('The source does not belong to the expected video.');
                }

                if($source['status'] !== 'probing' || 
                   $source['claim_token'] !== $claimToken || 
                   (int)$source['lease_active'] !== 1){
                    return false;
                }

                /**
                 * FOR UPDATE realiza una lectura actual de las versiones.
                 * No dependemos de una fotografía anterior de la transacción.
                 */
                $latestSourceId = $db->fetchOne(
                    <<<'SQL'
                    SELECT id
                    FROM video_source
                    WHERE video_id = :videoId
                    ORDER BY version DESC
                    LIMIT 1
                    FOR UPDATE
                    SQL,
                    ['videoId' => $videoId]
                );

                $isLatest = (int)$latestSourceId === (int)$source['id'];

                if($isLatest){
                    $db->executeStatement(
                        <<<'SQL'
                        UPDATE media_job
                        SET
                            status       = 'cancelled',
                            claim_token  = NULL,
                            locked_until = NULL,
                            finished_at  = CURRENT_TIMESTAMP,
                            updated_at   = CURRENT_TIMESTAMP
                        WHERE source_public_id = :source AND
                              status IN ('pending', 'running', 'retry') AND
                              stage IN (
                                    'extract_audio',
                                    'prepare_video',
                                    'prepare_audio',
                                    'prepare_subtitle'
                              )
                        SQL,
                        ['source' => $sourcePublicId]
                    );

                    $db->executeStatement(
                        'UPDATE video_source
                         SET processing_generation = NULL
                         WHERE id= ?',
                         [$source['id']]
                    );

                    $this->synchronizeTracks(
                        $db,
                        (int)$source['id'],
                        (int)$videoId,
                        $detectedTracks
                    );

                    $this->defaults->normalize((int)$source['id']);
                }

                /**
                 * La fuente antigua conserva su análisis como historial.
                 * No crea ni modifica pistas al terminar un trabajo obsoleto.
                 */
                $metadata['analysisVersion'] = 1;
                $metadata['supersededAtAnalysis'] = !$isLatest;

                $metadaJson = json_encode($metadata, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);

                $affected = $db->executeStatement(
                    <<<'SQL'
                    UPDATE video_source
                    SET
                        probe_metadata = :metadata,
                        duration_seconds = COALESCE(:duration, duration_seconds),
                        status = 'probed',
                        error_code = NULL,
                        claim_token = NULL,
                        locked_until = NULL,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE
                        id = :id AND
                        status = 'probing' AND
                        claim_token = :token AND
                        locked_until > CURRENT_TIMESTAMP
                    SQL,
                    [
                        'metadata' => $metadaJson,
                        'duration' => $metadata['durationSeconds'] ?? null,
                        'id'       => $source['id'],
                        'token'    => $claimToken,
                    ]
                );

                /**
                 * Si venció durante la sincronización, lanzar una excepción
                 * revierte también todos los cambios hechos a las pistas.
                 */
                if($affected !== 1){
                    throw new \RuntimeException('probe.claim_lost');
                }

                if($isLatest){
                    $this->outbox->enqueue(
                        eventType: 'video_source.analysis_completed',
                        destination: 'mercure',
                        aggregateId: $sourcePublicId,
                        payload:['sourcePublicId' => $sourcePublicId, 'status' => 'probed'],
                        topic: 'urn:video-source:'.$sourcePublicId,
                        deduplicationKey: 'probe-result: '.$claimToken,
                    );

                    $this->jobPlanner->scheduleSource($sourcePublicId);
                }

                return true;
            }
        );
    }

    private function synchronizeTracks(
        Connection $db,
        int $sourceId,
        int $videoId,
        array $detectedTracks,
    ): void {
        $existingTracks = $db->fetchAllAssociative(
            <<<'SQL'
            SELECT 
                id, 
                video_id, 
                type, 
                locale, 
                label, 
                codec, 
                is_default, 
                is_forced, 
                track_index, 
                created_at, 
                updated_at, 
                origin, 
                processing_status, 
                original_storage_key,
                playback_storage_key,
                detected_language,
                detected_label,
                source_default,
                source_forced,
                channels,
                channel_layout,
                sample_rate,
                metadata_overrides,
                processing_error,
                source_id 
            FROM video_track
            WHERE source_id = :sourceId
            ORDER BY id
            FOR UPDATE
            SQL,
            ['sourceId' => $sourceId]
        );

        $byIndex = [];

        foreach($existingTracks as $track){
            if((int)$track['video_id'] !== $videoId){
                throw new \LogicException('A track and its source belong to different videos.');
            }

            /**
             * Este sincronizador solo administra pistas embebidas.
             * Las externas se gestionarán por separado.
             */
            if($track['origin'] !== 'embedded'){
                continue;
            }

            if($track['track_index'] === null){
                throw new \LogicException('An embedded track must have a stream index.');
            }
            
            $index = (int)$track['track_index'];

            if(isset($byIndex[$index])){
                throw new \LogicException('Duplicate source stream index.');
            }

            $byIndex[$index] = $track;
        }

        $now = (string)$db->fetchOne('SELECT CURRENT_TIMESTAMP');

        foreach($detectedTracks as $index => $detected){
            $existing = $byIndex[$index] ?? null;

            $overrides = $existing === null ? 
                [] : 
                json_decode(
                    $existing['metadata_overrides'] ?? '{}', 
                    true, 
                    32, 
                    JSON_THROW_ON_ERROR
                );
            
            if(!is_array($overrides)){
                throw new \LogicException('Invalid metadata overrides.');
            }

            if($existing !== null && $existing['type'] !== $detected['type']){
                /**
                 * El original is inmutable: una pista con el mismo índice
                 * no debe cambiar silenciosamente de audio a subtítulo.
                 */
                throw new \LogicException('The type of an existing stream changed.');
            }

            $values = $detected;
            $values['updated_at'] = $now;

            foreach([
                'locale'    => 'locale',
                'label'     => 'label',
                'isDefault' => 'is_default',
                'isForced'  => 'is_forced',
            ] as $overrideKey => $column){
                if($existing !== null && array_key_exists($overrideKey, $overrides)){
                    $values[$column] = $existing[$column];
                }
            }

            if($existing === null){
                $db->insert('video_track', array_merge($values, [
                    'video_id'          => $videoId,
                    'source_id'         => $sourceId,
                    'track_index'       => $index,
                    'origin'            => 'embedded',
                    'processing_status' => 'pending',
                    'created_at'        => $now,
                ]));
            } else{
                /**
                 * Una pista que reaparece conserva su ID y preferencias,
                 * pero debe volver a prepararse antes de reproducirse.
                 */
                if($existing['processing_status'] === 'missing'){
                    $values['processing_status'] = 'pending';
                    $values['processing_error'] = null;
                    $values['playback_storage_key'] = null;
                }

                $db->update('video_track', $values, ['id' => $existing['id']]);
            }
        }

        /**
         * No eliminar pistas ausentes: conservamos IDs y referencias.
         * Se excluyen de reproducción mediante su estado.
         */
        foreach($byIndex as $index => $existing){
            if(!array_key_exists($index, $detectedTracks)){
                $db->update(
                    'video_track',
                    [
                        'processing_status' => 'missing',
                        'processing_error'  => 'probe.stream_missing',
                        'updated_at'        => $now,
                    ],
                    ['id' => $existing['id']]
                );
            }
        }
    }

    private function prepareTracks(array $metada): array {
        if(
            ($metada['schemaVersion'] ?? null) !== 1 || 
            !is_array($metada['streams'] ?? null) || 
            !array_is_list($metada['streams'])
        ){
            throw new \InvalidArgumentException('Invalid normalized probe metadata.');
        }

        $tracks = [];
        $seenIndexes = [];

        foreach($metada['streams'] as  $stream){

            if(!is_array($stream)){
                throw new \InvalidArgumentException('Invalid stream.');
            }

            $index = $stream['index'] ?? null;

            if(!is_int($index) || 
               $index < 0 || 
               isset($seenIndexes[$index])
            ){
                throw new \InvalidArgumentException('Invalid stream index.');
            }

            $seenIndexes[$index] = true;
            $type = $stream['type'] ?? null;

            if(!in_array($type, ['audio', 'subtitle'], true)){
                continue;
            }

            $language = $this->limitedText($stream['language'] ?? null, 35);
            
            $title = $this->limitedText($stream['title'] ?? null, 255);

            $default = (int)($stream['default'] ?? false);
            $forced = (int)($stream['forced'] ?? false);

            $tracks[$index] = [
                'type'              => $type,
                'codec'             => $this->limitedText($stream['codec'] ?? null, 50),
                'detected_language' => $language,
                'detected_label'    => $title,
                'source_default'    => $default,
                'source_forced'     => $forced,
                'locale'            => $this->locale($language),
                'label'             => mb_substr($title ?? ucfirst($type).' #'.$index, 0, 120),
                'is_default'        => $default,
                'is_forced'         => $forced,
                'channels'          => $stream['channels'] ?? null,
                'channel_layout'    => $this->limitedText($stream['channelLayout'] ?? null, 120),
                'sample_rate'       => $stream['sampleRate'] ?? null,
            ];
        }

        return $tracks;
    }

    private function locale(?string $language): string {
        if($language === null){
            return 'und';
        }

        try{
            $normalized = TranslationLocale::normalize($language);
        }catch(\InvalidArgumentException){
            return 'und';
        }

        $parts = explode('-', $normalized);

        if(strlen($parts[0]) === 3){
            try{
                $parts[0] = Languages::getAlpha2Code($parts[0]);
            }catch(MissingResourceException){
                // Algunos idiomas no tienen equivalencia de dos letras
            }
        }

        return implode('-', $parts);
    }

    private function limitedText(mixed $value, int $length): ?string {
        
        if(!is_string($value) || trim($value) === ''){
            return null;
        }

        return mb_substr(trim($value), 0, $length);
    }
}