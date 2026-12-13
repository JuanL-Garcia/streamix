<?php
declare(strict_types=1);
namespace App\Service;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
final class MediaProgressStore
{
    public function __construct(#[Autowire(service: 'cache.media_progress')] private readonly CacheItemPoolInterface $cache) {}
    public function save(string $job, string $token, array $data): void
    {
        try { $item = $this->cache->getItem($this->key($job, $token)); $item->set($data)->expiresAfter(86400); $this->cache->save($item); }
        catch (\Throwable) { /* El progreso es opcional; una caída de Redis no invalida la conversión. */ }
    }
    public function read(string $job, ?string $token): ?array
    {
        if ($token === null) return null;
        try { $item = $this->cache->getItem($this->key($job, $token)); return $item->isHit() && is_array($item->get()) ? $item->get() : null; }
        catch (\Throwable) { return null; }
    }
    private function key(string $job, string $token): string { return 'media_progress_'.hash('sha256', $job.':'.$token); }
}
