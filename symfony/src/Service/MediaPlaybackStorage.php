<?php

declare(strict_types = 1);

namespace App\Service;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

final class MediaPlaybackStorage
{
    private const UUID =
        '/\A[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-'
       .'[89ab][0-9a-f]{3}-[0-9a-f]{12}\z/';

    public function __construct(
        #[Autowire(env: 'MEDIA_WORK_DIR')]
        private readonly string $workDirectory,

        #[Autowire(env: 'MEDIA_PLAYBACK_DIR')]
        private readonly string $playbackDirectory,

        #[Autowire(env: 'MEDIA_ORIGINALS_DIR')]
        private readonly string $originalsDirectory,
    ) {
    }

    public function workFile(string $key): string
    {
        $path = $this->existingPath($this->workDirectory, $key);

        if (!is_file($path) || !is_readable($path)) {
            throw new \RuntimeException('media.input_missing');
        }

        return $path;
    }

    /**
    * Copia una salida a un directorio exclusivo del intento.
    *
    * El llamador debe mantener el bloqueo compartido de la fuente.
    *
    * @return array{key: string, path: string}
    */
    public function publishDirectory(
        string $workKey,
        callable $heartbeat,
    ): array {
        $heartbeat();

        $parts = explode('/', $workKey);

        if (count($parts) !== 4) {
            throw new \InvalidArgumentException('media.invalid_work_key');
        }

        foreach (array_slice($parts, 0, 3) as $uuid) {
            $this->assertUuid($uuid);
        }

        $operation = $parts[3];

        if (!in_array($operation, ['video', 'audio', 'subtitle'], true)) {
            throw new \InvalidArgumentException('media.invalid_operation');
        }

        $source = $this->existingPath($this->workDirectory, $workKey);

        if (!is_dir($source)) {
            throw new \RuntimeException('media.output_missing');
        }

        // Completar la enumeración antes de comenzar a copiar.
        $names = $this->publicationFiles($source, $operation);

        $parent = $this->root($this->playbackDirectory);

        foreach (array_slice($parts, 0, 3) as $part) {
            $parent = $this->ensureDirectory($parent, $part);
        }

        $target = $parent.'/'.$operation;

        // Nunca sobrescribir ni reutilizar un intento anterior.
        if (!@mkdir($target, 0700)) {
            throw new \RuntimeException('media.playback_directory_exists');
        }

        if (is_link($target) || realpath($target) !== $target) {
            throw new \RuntimeException('media.invalid_directory');
        }

        foreach ($names as $name) {
            $heartbeat();

            $from = $source.'/'.$name;
            $to = $target.'/'.$name;

            clearstatcache(true, $from);

            if (
                is_link($from)
                || realpath($from) !== $from
                || !is_file($from)
                || !is_readable($from)
            ) {
                throw new \RuntimeException('media.invalid_output_file');
            }

            $expectedSize = filesize($from);
            $expectedHash = hash_file('sha256', $from);

            if (
                $expectedSize === false
                || $expectedSize <= 0
                || $expectedHash === false
            ) {
                throw new \RuntimeException('media.output_missing');
            }

            $heartbeat();

            if (!copy($from, $to)) {
                throw new \RuntimeException('media.playback_copy_failed');
            }

            $heartbeat();

            clearstatcache(true, $to);

            if (
                is_link($to)
                || realpath($to) !== $to
                || !is_file($to)
                || filesize($to) !== $expectedSize
            ) {
                throw new \RuntimeException('media.playback_copy_mismatch');
            }

            $actualHash = hash_file('sha256', $to);

            if (
                $actualHash === false
                || !hash_equals($expectedHash, $actualHash)
            ) {
                throw new \RuntimeException('media.playback_copy_mismatch');
            }

            if (!chmod($to, 0600)) {
                throw new \RuntimeException(
                    'media.playback_permissions_failed'
                );
            }

            $heartbeat();
        }

        // Detectar archivos omitidos, adicionales o cambios en el origen.
        if (
            $this->publicationFiles($source, $operation) !== $names
            || $this->publicationFiles($target, $operation) !== $names
        ) {
            throw new \RuntimeException('media.playback_file_set_mismatch');
        }

        $heartbeat();

        return [
            'key' => $workKey,
            'path' => $target,
        ];
    }

    /**
     * Los procesadores usan bloqueo compartido.
     * La limpieza usa bloqueo exclusivo.
     *
     * Los archivos .locks no se eliminan: borrar uno permitiría crear
     * otro inode y perder la exclusión entre procesos.
     */
    public function withSourceLock(
        string $sourcePublicId,
        bool $exclusive,
        callable $operation,
    ): mixed {
        $this->assertUuid($sourcePublicId);

        $directory = $this->ensureDirectory(
            $this->root($this->workDirectory),
            '.locks'
        );

        $path = $directory.'/'.$sourcePublicId.'.lock';

        if (is_link($path)) {
            throw new \RuntimeException('media.invalid_lock');
        }

        $handle = fopen($path, 'c');

        if ($handle === false) {
            throw new \RuntimeException('media.lock_unavailable');
        }

        try {
            $mode = $exclusive ? LOCK_EX : LOCK_SH;

            if (!flock($handle, $mode | LOCK_NB)) {
                throw new \RuntimeException('media.source_busy');
            }

            try {
                return $operation();
            } finally {
                flock($handle, LOCK_UN);
            }
        } finally {
            fclose($handle);
        }
    }

    /**
     * Solo recibe claves capturadas por el servicio de retirada.
     * La ausencia de archivos es válida para permitir reintentos.
     */
    public function purgeSource(
        string $sourcePublicId,
        array $originalStorageKeys,
        callable $heartbeat,
    ): void {
        $this->assertUuid($sourcePublicId);

        foreach (array_unique($originalStorageKeys) as $key) {
            $parts = explode('/', $key);

            if (count($parts) !== 2 || $parts[1] !== 'original') {
                throw new \InvalidArgumentException('media.invalid_original_key');
            }

            $this->assertUuid($parts[0]);

            $this->removeTree(
                $this->root($this->originalsDirectory).'/'.$parts[0],
                $heartbeat
            );
        }

        $this->removeTree(
            $this->root($this->workDirectory).'/'.$sourcePublicId,
            $heartbeat
        );

        $this->removeTree(
            $this->root($this->playbackDirectory).'/'.$sourcePublicId,
            $heartbeat
        );
    }

    /** Retention only deletes the isolated work directory of one durable job. */
    public function purgeJobWork(string $source, string $job, bool $dryRun = false): int
    {
        return $this->purgeJobDirectory($this->workDirectory, $source, $job, $dryRun);
    }

    /** Caller has checked that no published key references this job. */
    public function purgeFailedJobOutput(string $source, string $job, bool $dryRun = false): int
    {
        return $this->purgeJobDirectory($this->playbackDirectory, $source, $job, $dryRun);
    }

    private function purgeJobDirectory(string $configuredRoot, string $source, string $job, bool $dryRun): int
    {
        $this->assertUuid($source);
        $this->assertUuid($job);
        // A misconfigured overlapping root must never turn work cleanup into original deletion.
        $roots = array_map($this->root(...), [$this->workDirectory, $this->playbackDirectory, $this->originalsDirectory]);
        foreach ($roots as $a => $left) {
            foreach ($roots as $b => $right) {
                if ($a !== $b && ($left === $right || str_starts_with($left.'/', $right.'/'))) {
                    throw new \RuntimeException('media.overlapping_storage_roots');
                }
            }
        }
        $root = $this->root($configuredRoot);
        $path = $root;
        foreach ([$source, $job] as $part) {
            $path .= '/'.$part;
            clearstatcache(true, $path);
            if (is_link($path)) throw new \RuntimeException('media.symbolic_link_not_allowed');
            if (!file_exists($path)) return 0;
            if (!is_dir($path) || realpath($path) !== $path) throw new \RuntimeException('media.invalid_cleanup_directory');
        }
        // Preflight the whole subtree before unlinking anything, including in dry-run.
        $bytes = $this->retentionSize($path);
        if (!$dryRun) {
            $this->removeTree($path, static function (): void {});
            $parent = $root.'/'.$source;
            if (is_dir($parent) && !is_link($parent) && iterator_count(new \FilesystemIterator($parent)) === 0) {
                @rmdir($parent);
            }
        }
        return $bytes;
    }

    private function retentionSize(string $path): int
    {
        clearstatcache(true, $path);
        if (is_link($path) || realpath($path) !== $path) throw new \RuntimeException('media.invalid_cleanup_path');
        if (is_file($path)) {
            $size = filesize($path);
            if ($size === false) throw new \RuntimeException('media.cleanup_stat_failed');
            return $size;
        }
        if (!is_dir($path)) throw new \RuntimeException('media.invalid_cleanup_path');
        $bytes = 0;
        $names = scandir($path);
        if ($names === false) throw new \RuntimeException('media.cleanup_listing_failed');
        foreach ($names as $name) {
            if ($name !== '.' && $name !== '..') $bytes += $this->retentionSize($path.'/'.$name);
        }
        return $bytes;
    }

    private function removeTree(string $path, callable $heartbeat): void
    {
        $heartbeat();

        if (is_link($path)) {
            throw new \RuntimeException('media.symbolic_link_not_allowed');
        }

        if (!file_exists($path)) {
            return;
        }

        if (is_dir($path)) {
            // Snapshot all names: directory iterators on Windows bind mounts can omit
            // entries; deleting during iteration also changes the directory offsets.
            $names = scandir($path);
            if ($names === false) throw new \RuntimeException('media.cleanup_listing_failed');
            foreach ($names as $name) {
                if ($name !== '.' && $name !== '..') $this->removeTree($path.'/'.$name, $heartbeat);
            }

            if (!rmdir($path)) {
                throw new \RuntimeException('media.cleanup_failed');
            }

            return;
        }

        if (!is_file($path) || !unlink($path)) {
            throw new \RuntimeException('media.cleanup_failed');
        }
    }

    private function existingPath(string $configuredRoot, string $key): string
    {
        $path = $this->root($configuredRoot);

        foreach (explode('/', $key) as $part) {
            if (
                $part === ''   ||
                $part === '.'  ||
                $part === '..' ||
                preg_match('/\A[a-zA-Z0-9_.-]+\z/', $part) !== 1
            ) {
                throw new \InvalidArgumentException('media.invalid_key');
            }

            $path .= '/'.$part;

            if (is_link($path) || realpath($path) !== $path) {
                throw new \RuntimeException('media.invalid_path');
            }
        }

        return $path;
    }

    private function ensureDirectory(string $parent, string $name): string
    {
        $path = $parent.'/'.$name;

        if (!is_dir($path)) {
            @mkdir($path, 0700);
        }

        if (
            is_link($path) ||
            !is_dir($path) ||
            realpath($path) !== $path
        ) {
            throw new \RuntimeException('media.invalid_directory');
        }

        return $path;
    }

    private function root(string $configuredRoot): string
    {
        if (is_link($configuredRoot)) {
            throw new \RuntimeException('media.invalid_root');
        }

        $root = realpath($configuredRoot);

        if ($root === false || !is_dir($root) || !is_writable($root)) {
            throw new \RuntimeException('media.storage_unavailable');
        }

        return rtrim($root, '/');
    }

    private function assertUuid(string $value): void
    {
        if (preg_match(self::UUID, $value) !== 1) {
            throw new \InvalidArgumentException('media.invalid_identifier');
        }
    }

    /**
     * @return list<string>
     */
    private function publicationFiles(
        string $directory,
        string $operation,
    ): array {
        clearstatcache(true, $directory);

        if (
            is_link($directory)
            || realpath($directory) !== $directory
            || !is_dir($directory)
            || !is_readable($directory)
        ) {
            throw new \RuntimeException('media.invalid_output_directory');
        }

        $entries = scandir($directory, SCANDIR_SORT_ASCENDING);

        if ($entries === false) {
            throw new \RuntimeException('media.output_listing_failed');
        }

        $names = [];

        $pattern = $operation === 'subtitle'
            ? '/\Atrack\.vtt\z/'
            : '/\A(?:index\.m3u8|segment_[0-9]{6,}\.ts)\z/';

        foreach ($entries as $name) {
            if ($name === '.' || $name === '..') {
                continue;
            }

            $path = $directory.'/'.$name;

            clearstatcache(true, $path);

            if (
                preg_match($pattern, $name) !== 1
                || is_link($path)
                || realpath($path) !== $path
                || !is_file($path)
                || !is_readable($path)
            ) {
                throw new \RuntimeException('media.unexpected_output_file');
            }

            $names[] = $name;
        }

        if ($operation === 'subtitle') {
            if ($names !== ['track.vtt']) {
                throw new \RuntimeException('media.output_missing');
            }
        } elseif (
            !in_array('index.m3u8', $names, true)
            || count($names) < 2
        ) {
            // Exigir playlist y al menos un segmento.
            throw new \RuntimeException('media.incomplete_playlist');
        }

        return $names;
    }
}