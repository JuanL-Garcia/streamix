<?php

declare(strict_types = 1);

namespace App\Service;

use App\Exception\MediaOutputAlreadyExistsException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class MediaWorkStorage
{
    private const UUID_PATTERN = '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-'
                                .'[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/';
    
    public function __construct(#[Autowire(env: 'MEDIA_WORK_DIR')] private readonly string $workDirectory){
        // ...
    }

    /**
     * Reserva una carpeta que no debe existir previamente.
     * Ejemplo de key:
     * sourceUuid/jobUuid/claimToken/audio
     * 
     * @return array{key: string, path: string}
     */
    public function reserve(
        string $sourcePublicId,
        string $jobPublicId,
        string $claimToken,
        string $operation,
    ): array {

        foreach([$sourcePublicId, $jobPublicId,$claimToken] as $identifier){
            if(preg_match(self::UUID_PATTERN, $identifier) !== 1){
                throw new \InvalidArgumentException('media.invalid_storage_identifier');
            }
        }

        if(!in_array($operation, ['extract-audio', 'video', 'audio', 'subtitle'], true)){
            throw new \InvalidArgumentException('media.invalid_storage_operation');
        }

        $root = $this->root();

        $sourceDirectory = $this->ensureDirectory($root, $sourcePublicId);
        $jobDirectory = $this->ensureDirectory($sourceDirectory, $jobPublicId);
        $attemptDirectory = $this->ensureDirectory($jobDirectory, $claimToken);
        $outputDirectory = $attemptDirectory.'/'.$operation;

        /**
         * No usar mkdir recursivo aquí.
         * Esta creación es la reserva exclusiva de la operación.
         */
        if(!@mkdir($outputDirectory, 0700)){
            clearstatcache(true, $outputDirectory);

            if(file_exists($outputDirectory) || is_link($outputDirectory)){
                throw new MediaOutputAlreadyExistsException();
            }

            throw new \RuntimeException('media.output_directory_creation_failed');
        }

        if(is_link($outputDirectory) || realpath($outputDirectory) !== $outputDirectory){
            throw new \RuntimeException('media.invalid_output_directory');
        }

        return [
            'key'  => implode('/', [
                $sourcePublicId,
                $jobPublicId,
                $claimToken,
                $operation,
            ]),
            'path' => $outputDirectory
        ];
    }

    private function root(): string {
        if(is_link($this->workDirectory)){
            throw new \RuntimeException('media.invalid_work_directory');
        }

        $root = realpath($this->workDirectory);

        if($root === false || !is_dir($root) || !is_writable($root)){
            throw new \RuntimeException('media.work_directory_unavailable');
        }

        return rtrim($root, DIRECTORY_SEPARATOR);
    }

    private function ensureDirectory(string $parent, string $name): string {
        $path = $parent.'/'.$name;

        if(is_link($path)){
            throw new \RuntimeException('media.symbolic_link_not_allowed');
        }

        if(!is_dir($path)){
            $created = @mkdir($path, 0700);

            clearstatcache(true, $path);

            /**
             * Otro trabajo puede haber creado un directorio padre.
             * Aceptamos únicamente un directorio real dentro del padre
             */
            if(!$created && !is_dir($path)){
                throw new \RuntimeException('media.work_directory_creation_failed');
            }
        }

        if(is_link($path) || realpath($path) !== $path || !is_writable($path)){
            throw new \RuntimeException('media.invalid_work_directory');
        }

        return $path;
    }
}