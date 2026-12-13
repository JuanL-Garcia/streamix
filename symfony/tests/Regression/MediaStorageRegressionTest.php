<?php
declare(strict_types=1);

namespace App\Tests\Regression;

use App\Service\{MediaOutputVerifier, MediaPlaybackStorage, MediaProcessRunner, MediaWorkStorage};
use App\Tests\Support\{StreamingFixtures, TemporaryMedia};
use PHPUnit\Framework\TestCase;
use Symfony\Component\Process\Exception\ProcessTimedOutException;

final class MediaStorageRegressionTest extends TestCase
{
    private TemporaryMedia $media;
    private MediaWorkStorage $work;
    private MediaPlaybackStorage $playback;

    protected function setUp(): void
    {
        $this->media = new TemporaryMedia();
        $this->work = new MediaWorkStorage($this->media->root.'/work');
        $this->playback = new MediaPlaybackStorage($this->media->root.'/work', $this->media->root.'/playback', $this->media->root.'/originals');
    }

    protected function tearDown(): void { $this->media->cleanup(); }

    private function reserve(): array
    {
        return $this->work->reserve(StreamingFixtures::uuid(), StreamingFixtures::uuid(), StreamingFixtures::uuid(), 'video');
    }

    public function testPublicationCopiesTheCompleteSnapshotAndDoesNotOverwrite(): void
    {
        $output = $this->reserve();
        file_put_contents($output['path'].'/index.m3u8', "#EXTM3U\n#EXT-X-ENDLIST\n");
        for ($i = 0; $i < 170; ++$i) {
            file_put_contents($output['path'].'/'.sprintf('segment_%06d.ts', $i), random_bytes(256));
        }
        $beats = 0;
        $published = $this->playback->publishDirectory($output['key'], static function () use (&$beats): void { ++$beats; });
        $names = array_values(array_diff(scandir($output['path']), ['.', '..']));
        self::assertSame($names, array_values(array_diff(scandir($published['path']), ['.', '..'])));
        foreach ($names as $name) {
            self::assertSame(hash_file('sha256', $output['path'].'/'.$name), hash_file('sha256', $published['path'].'/'.$name));
        }
        self::assertGreaterThan(1, $beats);
        $this->expectException(\RuntimeException::class);
        $this->playback->publishDirectory($output['key'], static function (): void {});
    }

    public function testSymbolicLinkCannotEscapeManagedStorage(): void
    {
        $output = $this->reserve();
        file_put_contents($output['path'].'/index.m3u8', "#EXTM3U\n#EXT-X-ENDLIST\n");
        file_put_contents($this->media->root.'/outside.ts', 'outside');
        self::assertTrue(symlink($this->media->root.'/outside.ts', $output['path'].'/segment_000000.ts'));
        $this->expectException(\RuntimeException::class);
        $this->playback->publishDirectory($output['key'], static function (): void {});
    }

    public function testIncompletePlaylistIsRejectedBeforeItCanBePublishedAsReady(): void
    {
        $output = $this->reserve();
        file_put_contents($output['path'].'/index.m3u8', "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nsegment_000000.ts\n");
        $verifier = new MediaOutputVerifier(new MediaProcessRunner(), '/usr/bin/ffmpeg', '/usr/bin/ffprobe');
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('media.incomplete_playlist');
        $verifier->verifyHls($output['path'], 'video', 'h264', static function (): void {});
    }

    public function testProcessTimeoutStopsUnresponsiveChild(): void
    {
        $this->expectException(ProcessTimedOutException::class);
        (new MediaProcessRunner())->run([PHP_BINARY, '-r', 'sleep(10);'], $this->media->root, static function (): void {}, 0.3);
    }

    public function testFailedProcessCannotBeMistakenForSuccessfulOutput(): void
    {
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('media.process_failed');
        (new MediaProcessRunner())->run([PHP_BINARY, '-r', 'exit(2);'], $this->media->root, static function (): void {}, 5);
    }
}
