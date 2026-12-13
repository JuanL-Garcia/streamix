<?php
declare(strict_types=1);

namespace App\Tests\Support;

use Symfony\Component\Filesystem\Filesystem;

/** Fixture aleatorio en /tmp; padre explícito opcional para probar el tipo de volumen real. */
final class TemporaryMedia
{
    public readonly string $root;
    private readonly string $parent;

    public function __construct(?string $parent = null)
    {
        $resolved = realpath($parent ?? sys_get_temp_dir());
        if ($resolved === false || !is_dir($resolved) || !is_writable($resolved)) throw new \RuntimeException('Test media parent unavailable.');
        $this->parent = rtrim($resolved, '/');
        $this->root = $this->parent.'/streaming-regression-'.bin2hex(random_bytes(12));
        foreach (['originals', 'work', 'playback'] as $name) {
            if (!mkdir($this->root.'/'.$name, 0700, true)) { throw new \RuntimeException('Cannot create test media directory.'); }
        }
    }

    public function cleanup(): void
    {
        $parent = $this->parent;
        if ($parent === false || dirname($this->root) !== $parent || !preg_match('/^streaming-regression-[a-f0-9]{24}$/D', basename($this->root)) || is_link($this->root)) {
            throw new \LogicException('Refusing unsafe fixture cleanup.');
        }
        (new Filesystem())->remove($this->root);
    }
}
