<?php

declare(strict_types = 1);

namespace App\Service;

use App\Exception\FfprobeException;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Process\Exception\ExceptionInterface;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

final class FfprobeService
{
    //limite combinado de stdout y stderr
    private const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

    /**
     * Contenedores de archivos originales admitidos inicialmente.
     * No adminitmos playlists HLS, archivos concat ni entradas de red.
     */
    private const ALLOWED_FORMATS = 'mov,matroska,webm,avi,mpegts,mpeg,flv,ogg,asf';

    /**
     * Seleccionamos los campos necesarios.
     * Evitamos incluir filename y otros datos de ubicación interna.
     */
    private const SHOW_ENTRIES =
        'format=format_name,duration,bit_rate'.
        ':stream=index,codec_type,codec_name,profile,level,duration,'.
        'width,height,pix_fmt,avg_frame_rate,sample_aspect_ratio,'.
        'sample_rate,channels,channel_layout,bit_rate,'.
        'color_range,color_space,color_transfer,color_primaries'.
        ':stream_tags=language,title'.
        ':stream_disposition=default,forced,attached_pic,'.
        'hearing_impaired,visual_impaired'.
        ':stream_side_data';
    
    public function __construct(
        private readonly VideoSourceStorage $videoStorage,
        private readonly LoggerInterface $logger,
        #[Autowire(env: 'FFPROBE_BINARY')]
        private readonly string $binary,
        private readonly float $timeoutSeconds = 120.0,
    ){
        if(!is_finite($this->timeoutSeconds) || $this->timeoutSeconds <= 0){
            throw new \InvalidArgumentException('The probe timeout must be a positive finite number.');
        }
    }

    /**
     * Analiza un original sin modificar entidades ni archivos
     * 
     * @return array{
     *      schemaVersion: int,
     *      durationSeconds: ?float,
     *      durationOrigin: ?string,
     *      formatName: ?string,
     *      bitRate: ?int,
     *      streams list<array<string, mixed>>
     * }
     */
    public function probe(string $storageKey): array {
        try{
            
            $path = $this->videoStorage->resolveOriginalPath($storageKey);
        
        } catch(\InvalidArgumentException | \RuntimeException $exception){

            throw new FfprobeException('probe.original_unavailable', $exception);
        }

        if(!str_starts_with($this->binary, '/') || 
           !is_file($this->binary) || 
           !is_executable($this->binary)
        ){

            throw new FfprobeException('probe.binary_unavailable');

        }

        /**
         * Cada elemento es un argumento independiente.
         * No construimos una cadena para ejecutarla mediante shell
         */
        $process = new Process([
            $this->binary, '-hide_banner', 
            '-v', 'error', 
            '-protocol_whitelist', 'file', 
            '-format_whitelist', self::ALLOWED_FORMATS, 
            '-show_entries', self::SHOW_ENTRIES, 
            '-of', 'json', 
            '-i', $path
        ]);

        $process->setTimeout($this->timeoutSeconds);

        // ffprobe puede trabajar sin emitir salida durante varios segundos.
        $process->setIdleTimeout(null);

        $stdout = '';
        $stderr = '';
        $receivedBytes = 0;

        try{
            $process->run(
                function(string $type, string $chunk) use (
                    $process,
                    &$stdout,
                    &$stderr,
                    &$receivedBytes
                ): void {
                    /**
                     * Conservamos nuestros buffers limitados y liberamos
                     * las copias internas que mantiene Symfony Process
                     */
                    $process->clearOutput();
                    $process->clearErrorOutput();

                    $receivedBytes += strlen($chunk);

                    if($receivedBytes > self::MAX_OUTPUT_BYTES){
                        throw new FfprobeException('probe.output_limit');
                    }

                    if($type === Process::OUT){
                        $stdout .= $chunk;
                    } else{
                        $stderr .= $chunk;
                    }
                }
            );
        } catch(ProcessTimedOutException $exception){

            throw new FfprobeException('probe.timeout', $exception);

        } catch(ExceptionInterface $exception){

            throw new FfprobeException('probe.execution_failed', $exception);

        } finally{
            // También se ejecuta si nuestro callback interrumpe el proceso.
            if($process->isRunning()){
                $process->stop(1.0);
            }
        }

        if(!$process->isSuccessful()) {
            $this->logger->warning('ffprobe could not analyze an original.', [
                'storageKey' => $storageKey,
                'exitCode' => $process->getExitCode(),
                'stderr' => substr($stderr, 0, 4000),
            ]);

            throw new FfprobeException('probe.execution_failed');
        }

        try{
            $document = json_decode(
                $stdout,
                true,
                64,
                JSON_THROW_ON_ERROR
            );
        } catch(\JsonException $exception){

            throw new FfprobeException('probe.invalid_json', $exception);

        }

        if(!is_array($document)){

            throw new FfprobeException(('probe.invalid_result'));

        }

        return $this->normalize($document);

    }

    private function normalize(array $document): array {

        $format = $document['format'] ?? null;
        $rawStreams = $document['streams'] ?? null;

        if(!is_array($format) || 
           !is_array($rawStreams) || 
           !array_is_list($rawStreams)
        ){
            throw new FfprobeException('probe.invalid_result');
        }

        $streams = [];
        $seenIndexes = [];
        $hasVideo = false;

        foreach($rawStreams as $stream){
            if(!is_array($stream)){
                throw new FfprobeException('probe.invalid_result');
            }

            $index = $stream['index'] ?? null;

            if(!is_int($index) || 
               $index < 0 || 
               isset($seenIndexes[$index])
            ){
                throw new FfprobeException('probe.invalid_result');
            }

            $seenIndexes[$index] = true;

            $tags = is_array($stream['tags'] ?? null) ? 
                    array_change_key_case($stream['tags'], CASE_LOWER) : 
                    [];
            
            $disposition = is_array($stream['disposition'] ?? null) ?
                           $stream['disposition'] :
                           [];

            $type = $this->text($stream['codec_type'] ?? null);
            $attachedPicture = $this->flag($disposition['attached_pic'] ?? null);

            // Una portada puede aparecer como stream de tipo video.
            if($type === 'video' && !$attachedPicture){
                $hasVideo = true;
            }

            $languageTag = $this->text($tags['language'] ?? null);
            $language = $languageTag;

            if($language !== null && 
               in_array(
                    strtolower($language), 
                    ['und', 'unknown', 'n/a'], 
                    true
                )
            ){
                $language = null;
            }

            $streams[] = [
                'index'             => $index,
                'type'              => $type,
                'codec'             => $this->text($stream['codec_name'] ?? null),
                'profile'           => $this->text($stream['profile'] ?? null),
                'level'             => $this->positiveInteger($stream['level'] ?? null),
                'durationSeconds'   => $this->positiveNumber($stream['duration'] ?? null),
                // Etiqueta original y valor utilizable, sin inventar idioma
                'languageTag'       => $languageTag,
                'language'          => $language,
                'title'             => $this->text($tags['title'] ?? null),
                'default'           => $this->flag($disposition['default'] ?? null),
                'forced'            => $this->flag($disposition['forced'] ?? null),
                'attachedPicture'   => $attachedPicture,
                'hearingImpaired'   => $this->flag($disposition['hearing_impaired'] ?? null),
                'visualImpaired'    => $this->flag($disposition['visual_impaired'] ?? null),
                'width'             => $this->positiveInteger($stream['width'] ?? null),
                'height'            => $this->positiveInteger($stream['height'] ?? null),
                'pixelFormat'       => $this->text($stream['pix_fmt'] ?? null),
                'averageFrameRate'  => $this->frameRate($stream['avg_frame_rate'] ?? null),
                'sampleAspectRatio' => $this->text($stream['sample_aspect_ratio'] ?? null),
                'channels'          => $this->positiveInteger($stream['channels'] ?? null),
                'channelLayout'     => $this->text($stream['channel_layout'] ?? null),
                'sampleRate'        => $this->positiveInteger($stream['sample_rate'] ?? null),
                'bitRate'           => $this->positiveInteger($stream['bit_rate'] ?? null),
                'colorRange'        => $this->text($stream['color_range'] ?? null),
                'colorSpace'        => $this->text($stream['color_space'] ?? null),
                'colorTransfer'     => $this->text($stream['color_transfer'] ?? null),
                'colorPrimaries'    => $this->text($stream['color_primaries'] ?? null),
                // Puede incluir rotación y metadatos adicionales de imagen.
                'sideData'          => is_array($stream['side_data_list'] ?? null) ? $stream['side_data_list'] : [],
            ];
        }

        if(!$hasVideo){
            throw new FfprobeException('probe.no_video');
        }

        $duration = $this->positiveNumber($format['duration'] ?? null);

        return [
            'schemaVersion'   => 1,
            'durationSeconds' => $duration,
            'durationOrigin'  => $duration !== null ? 'format' : null,
            'formatName'      => $this->text($format['format_name'] ?? null),
            'bitRate'         => $this->positiveInteger($format['bit_rate'] ?? null),
            'streams'         => $streams,
        ];
    }

    private function text(mixed $value): ?string {
        if(!is_string($value)){
            return null;
        }

        $value = trim($value);

        return $value != '' ? $value : null;
    }

    private function flag(mixed $value): ?bool {
        return $value === 1 || $value === '1' || $value === true;
    }

    private function positiveNumber(mixed $value): ?float {
        if ((!is_int($value) && 
             !is_float($value) && 
             !is_string($value)) || 
             !is_numeric($value)
        ) {
            return null;
        }

        $number = (float) $value;

        return is_finite($number) && $number > 0 ? $number : null;
    }

    private function positiveInteger(mixed $value): ?int {
        // Estos campos llegan como enteros o cadenas numéricas de ffprobe.
        if (!is_int($value) && !is_string($value)) {
            return null;
        }

        $number = filter_var(
            $value,
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 1]]
        );

        return $number === false ? null : $number;
    }

    private function frameRate(mixed $value): ?float {
        if (!is_string($value)) {
            return null;
        }

        $parts = explode('/', $value);

        if (count($parts) !== 2) {
            return $this->positiveNumber($value);
        }

        $numerator = $this->positiveNumber($parts[0]);
        $denominator = $this->positiveNumber($parts[1]);

        if ($numerator === null || $denominator === null) {
            return null;
        }

        return $this->positiveNumber($numerator / $denominator);
    }
}