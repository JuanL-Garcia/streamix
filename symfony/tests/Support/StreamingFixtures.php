<?php
declare(strict_types=1);

namespace App\Tests\Support;

use App\Entity\{User, Video};
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;

/** Fixtures propios: nunca vacía tablas ni toca los archivos de desarrollo. */
final class StreamingFixtures
{
    private array $users = [];
    private array $series = [];
    private array $videos = [];

    public function __construct(public readonly Connection $db, private readonly EntityManagerInterface $em)
    {
        self::guard($db);
    }

    public static function guard(Connection $db): void
    {
        if (!str_ends_with((string) $db->fetchOne('SELECT DATABASE()'), '_test')) {
            throw new \LogicException('Streaming regressions require a database ending in _test.');
        }
    }

    public static function uuid(): string { return (new Video())->getPublicId(); }

    public function user(): User
    {
        $name = 'regression-'.bin2hex(random_bytes(8));
        $user = (new User())->setEmail($name.'@example.test')->setUsername($name)
            ->setRoles(['ROLE_USER'])->setInterfaceLocale('es')->setIsVerified(true)
            ->setPassword(password_hash('Regression-42!', PASSWORD_BCRYPT))
            ->setCreatedAt(new \DateTimeImmutable())->setUpdatedAt(new \DateTimeImmutable());
        $this->em->persist($user);
        $this->em->flush();
        $this->users[] = $user->getId();
        return $user;
    }

    public function video(bool $published = true): array
    {
        $now = date('Y-m-d H:i:s');
        $this->db->insert('series', ['age_rating' => 0, 'is_published' => (int) $published, 'created_at' => $now, 'updated_at' => $now]);
        $series = (int) $this->db->lastInsertId();
        $this->series[] = $series;
        $this->db->insert('season', ['series_id' => $series, 'season_number' => 1, 'is_published' => (int) $published, 'created_at' => $now, 'updated_at' => $now]);
        $season = (int) $this->db->lastInsertId();
        $publicId = self::uuid();
        $this->db->insert('video', ['public_id' => $publicId, 'season_id' => $season, 'episode_number' => 1,
            'filepath' => '/regression/not-a-real-media-file', 'duration' => 600, 'created_at' => $now, 'updated_at' => $now]);
        $video = ['id' => (int) $this->db->lastInsertId(), 'publicId' => $publicId];
        $this->videos[] = $video;
        return $video;
    }

    public function source(array $video, int $version = 1, bool $ready = true): array
    {
        $publicId = self::uuid();
        $now = date('Y-m-d H:i:s');
        $this->db->insert('video_source', [
            'public_id' => $publicId, 'video_id' => $video['id'], 'version' => $version,
            'storage_key' => $publicId.'/original', 'original_filename' => 'regression.mp4',
            'status' => $ready ? 'ready' : 'probed', 'duration_seconds' => 600,
            'playback_storage_key' => $ready ? $publicId.'/fixture/index.m3u8' : null,
            'probe_metadata' => json_encode(['analysisVersion' => 1, 'schemaVersion' => 1,
                'streams' => [['index' => 0, 'type' => 'video', 'attachedPicture' => false]]], JSON_THROW_ON_ERROR),
            'attempts' => 0, 'created_at' => $now, 'updated_at' => $now,
        ]);
        $source = ['id' => (int) $this->db->lastInsertId(), 'publicId' => $publicId];
        if ($ready) {
            $this->db->update('video', ['current_source_id' => $source['id']], ['id' => $video['id']]);
        }
        return $source;
    }

    public function track(array $video, array $source, string $type = 'audio', int $index = 1): int
    {
        $now = date('Y-m-d H:i:s');
        $this->db->insert('video_track', [
            'video_id' => $video['id'], 'source_id' => $source['id'], 'type' => $type,
            'locale' => $type === 'audio' ? 'en' : 'es', 'label' => 'Regression '.$type,
            'codec' => $type === 'audio' ? 'aac' : 'webvtt', 'origin' => 'embedded',
            'track_index' => $index, 'is_default' => 0, 'is_forced' => 0,
            'source_default' => 0, 'source_forced' => 0, 'processing_status' => 'ready',
            'playback_storage_key' => $source['publicId'].'/fixture/'.$index.'/index.m3u8',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        return (int) $this->db->lastInsertId();
    }

    public function cleanup(): void
    {
        self::guard($this->db);
        while ($this->db->isTransactionActive()) { $this->db->rollBack(); }
        foreach ($this->videos as $video) {
            $sources = array_unique([
                ...$this->db->fetchFirstColumn('SELECT public_id FROM video_source WHERE video_id = ?', [$video['id']]),
                ...$this->db->fetchFirstColumn('SELECT source_public_id FROM media_job WHERE video_public_id = ?', [$video['publicId']]),
            ]);
            foreach ($sources as $source) { $this->db->delete('outbox_event', ['aggregate_id' => $source]); }
            $this->db->delete('media_job', ['video_public_id' => $video['publicId']]);
            $this->db->delete('progress', ['video_id' => $video['id']]);
            $this->db->delete('playback_session', ['video_id' => $video['id']]);
            $this->db->delete('user_video_preference', ['video_id' => $video['id']]);
            $this->db->update('video', ['current_source_id' => null], ['id' => $video['id']]);
            $this->db->delete('video_track', ['video_id' => $video['id']]);
            $this->db->delete('video_source', ['video_id' => $video['id']]);
            $this->db->delete('video', ['id' => $video['id']]);
        }
        foreach ($this->series as $id) {
            $this->db->delete('season', ['series_id' => $id]);
            $this->db->delete('series', ['id' => $id]);
        }
        foreach ($this->users as $id) {
            $this->db->delete('outbox_event', ['topic' => 'urn:user:'.$id.':playback']);
            $this->db->delete('user_session', ['user_id' => $id]);
            $this->db->delete('user', ['id' => $id]);
        }
        $this->em->clear();
    }
}
