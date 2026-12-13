<?php

declare(strict_types = 1);

namespace App\Service;

use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\File\UploadedFile;

final class VideoSourceStorage
{
    private const UUID_PATTERN = '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-'.
                                 '[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/D';

    public function __construct(
        #[Autowire(env: 'MEDIA_ORIGINALS_DIR')]
        private readonly string $originalsDirectory,
        private readonly LoggerInterface $logger
    ){ }

    /**
     * @return array{
     *      storeKey: string,
     *      sizeBytes: int,
     *      sha256: string
     * }
     */
    public function store(UploadedFile $file, string $sourcePublicId): array {
        
        if(!$file->isValid()){
            throw new \InvalidArgumentException('Invalid uploaded file');
        }

        if(preg_match(self::UUID_PATTERN, $sourcePublicId) !== 1){
            throw new \InvalidArgumentException('Invalid source UUID');
        }

        $root = $this->root();
        $directory = $root.'/'.$sourcePublicId;
        $storageKey = $sourcePublicId.'/original';

        // mkdir reserva un directorio nuevo. Si ya existe, no sobrescribimos
        if(!@mkdir($directory, 0700)){
            throw new \RuntimeException('Could not reserve the original storage directory');
        }

        try{
            $stored = $file->move($directory, 'original');
            $path = $stored->getPathname();

            if(!@chmod($path, 0600)){
                throw new \RuntimeException('Could not set original file permissions');
            }

            $size = filesize($path);
            $sha256 = hash_file('sha256', $path);

            if($size === false || $size <= 0 || $sha256 === false){
                throw new \RuntimeException('Could not inspect the stored original');
            }

            return [
                'storageKey' => $storageKey,
                'sizeBytes'  => $size,
                'sha256'     => $sha256,
            ];
        } catch(\Throwable $exception){
            $this->discardSafely($storageKey);

            throw $exception;
        }
    }

    /**
     * Compensación de una subida que no llegó a persistirse.
     * Un fallo de limpieza se registra sin ocultar el error original
     */
    public function discardSafely(string $storageKey): void{
        try{
            $parts = explode('/', $storageKey);

            if(count($parts) !== 2 || 
               $parts[1] !== 'original' || 
               preg_match(self::UUID_PATTERN, $parts[0]) !== 1
            ){
                throw new \InvalidArgumentException('Invalid storage key.');
            }

            $directory = $this->root().'/'.$parts[0];

            if(is_link($directory)){
                throw new \RuntimeException('Refusing cleanup through a symbolic link');
            }

            $path = $directory.'/original';

            if((file_exists($path) || is_link($path)) && !@unlink($path)){
                throw new \RuntimeException('Could not remove the incomplete original');
            }

            if(is_dir($directory) && !@rmdir($directory)){
                throw new \RuntimeException('Could not remove the original directory.');
            }

        } catch(\Throwable $exception){
            $this->logger->error('Original file cleanup failed.', [
                'storageKey' => $storageKey,
                'exception'  => $exception,
            ]);
        }
    }

    private function root(): string{

        $root = realpath($this->originalsDirectory);

        if($root === false || 
           !is_dir($root) || 
           !is_writable($root)
        ){
            throw new \RuntimeException('The original store directory is unavailable.');
        }

        return rtrim($root, DIRECTORY_SEPARATOR);
    }

    /**
     * obtiene la ruta de un original administrado por la aplicación.
     */
    public function resolveOriginalPath(string $storageKey): string {
        $parts = explode('/', $storageKey);

        if(count($parts) !== 2 || 
           $parts[1] !== 'original' ||
           preg_match(self::UUID_PATTERN, $parts[0]) !== 1
        ){
            throw new \InvalidArgumentException('Invalid storage key.');
        }

        $root = $this->root();
        $directory = $root.'/'.$parts[0];
        $candidate =$directory.'/original';

        //No permitir que un enlace apunte a otro archivo o directorio.
        if(is_link($directory) || is_link($candidate)){
            throw new \RuntimeException('Symbolic links are not allowed for originals');
        }

        $resolved = realpath($candidate);

        if($resolved === false || 
           $resolved !== $candidate || 
           !is_file($resolved) || 
           !is_readable($resolved)
        ){
            throw new \RuntimeException('The original file is unavailable or unreadable.');
        }

        return $resolved;
    }
}