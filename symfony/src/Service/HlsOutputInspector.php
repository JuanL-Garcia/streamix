<?php
declare(strict_types = 1);

namespace App\Service;

use LDAP\Result;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Centraliza la información que necesitan tanto los trabajos nuevos como el comando para actualizar salidas existentes.
 * Para el video calcula el desplazamiento entre el tiempo del original y el MPEG-TS. 
 * Esto importa porque -copyts -start_at_zero no garantiza que el multiplexor conserve exactamente esos mismos tiempos en la salida.
 * ver documentación de FFmpeg:
 * https://ffmpeg.org/ffmpeg.html#Advanced-options
 * 
 * Aquí mantenemos una convención: los subtítulos externos deben estar sincronizados con la línea de tiempo del original, 
 * cuyo inicio se normaliza a cero. El servicio no corrige un SRT que ya venga adelantado o atrasado respecto del contenido.
 */
final class HlsOutputInspector
{
    public function __construct(
        private readonly MediaOutputVerifier $verifier,
        private readonly MediaProcessRunner $runner,
        private readonly VideoSourceStorage $originals,

        #[Autowire(env: 'FFPROBE_BINARY')]
        private readonly string $ffprobe,
    ){
        // ...
    }

    public function inspect(
        string $directory,
        string $type,
        array $input,
        callable $heartbeat,
    ): array {
        if($type === 'subtitle'){
            $this->verifier->verifyWebVtt($directory, $heartbeat);

            $path = $directory.'/track.vtt';
            $text = file_get_contents($path);

            if($text === false || str_contains($text, 'X-TIMESTAMP-MAP')){
                throw new \RuntimeException('media.unexpected_subtitle_timestamp_map');
            }

            return [
                'outputCodec' => 'webvtt',
                'hls'         => [
                    'schemaVersion' => 2,
                    'bytes'         => strlen($text),
                ]
            ];
        }

        if(!in_array($type, ['video', 'audio'], true)){
            throw new \InvalidArgumentException('Invalid media type.');
        }

        $result = $this->verifier->verifyHls(
            $directory,
            $type,
            $type == 'video' ? 'h264' : 'aac',
            $heartbeat
        );

        $result['hls']['schemaVersion'] = 2;

        if($type === 'video'){
            $offset = $this->originalVideoOffset90k($input, $heartbeat);

            // Relaciona el cero del original normalizado con MPEG-TS.
            $timestamp = $result['hls']['firstTimestamp90k'] - $offset;

            // Los timestamps MPEG-TS utilizan 33 bits.
            $wrap = 1 << 33;

            $result['hls']['timestampMap90k'] = (($timestamp % $wrap) + $wrap) % $wrap;
        }

        return $result;
    }

    private function originalVideoOffset90k(
        array $input,
        callable $heartbeat,
    ): int {
        $key = $input['sourceStorageKey'] ?? null;
        $index = $input['streamIndex'] ?? null;

        if(!is_string($key) || !is_int($index) || $index < 0){
            throw new \RuntimeException('media.invalid_video_input');
        }

        $path = $this->originals->resolveOriginalPath($key);

        $json = $this->runner->run(
            [
                $this->ffprobe,
                '-v', 'error',
                '-protocol_whitelist', 'file',
                '-show_entries',
                'format=start_time:stream=index,codec_type,start_time',
                '-of', 'json',
                $path,
            ],
            dirname($path),
            $heartbeat,
            30
        );

        $metadata = json_decode(
            $json,
            true,
            32,
            JSON_THROW_ON_ERROR
        );

        $formatStart = $metadata['format']['start_time'] ?? null;
        $videoStart = null;

        foreach($metadata['streams'] ?? [] as $stream){
            if(
                ($stream['index'] ?? null) === $index &&
                ($stream['codec_type'] ?? null) === 'video'
            ){
                $videoStart = $stream['start_time'] ?? null;
                break;
            }
        }

        if(
            !is_numeric($formatStart) || 
            !is_numeric($videoStart) || 
            !is_finite((float)$formatStart) || 
            !is_finite((float)$videoStart)
        ){
            throw new \RuntimeException('media.original_timestamp_missing');
        }

        $offset = (float)$videoStart - (float)$formatStart;

        if(abs($offset) > 86_400){
            throw new \RuntimeException('media.original_timestamp_invalid');
        }

        return (int)round($offset * 90_000);
    }
}