<?php
namespace App\Tests\Api;
use App\Service\{MediaJobRetry, MediaJobWriter, MediaJobCoordinator};
use App\Tests\Support\StreamingFixtures;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class ProcessingRetryTest extends WebTestCase
{
    private function job($db, $writer, array $video, array $source, string $generation, int $track, string $codec = 'webvtt'): string
    {
        $id = $db->transactional(fn() => $writer->create($source['publicId'], $video['publicId'], $generation,
            'prepare_subtitle', $track, ['sourceStorageKey' => $source['publicId'].'/original', 'codec' => $codec, 'origin' => 'embedded', 'streamIndex' => 3]));
        $db->update('media_job', ['status' => 'failed', 'attempts' => 3, 'error_code' => 'media.processing_failed'], ['public_id' => $id]);
        return $id;
    }

    public function testRetryIsIsolatedDurableAndRejectsDuplicates(): void
    {
        static::bootKernel();
        $em = static::getContainer()->get(EntityManagerInterface::class); $db = $em->getConnection();
        $fixtures = new StreamingFixtures($db, $em);
        try {
            $video = $fixtures->video(); $source = $fixtures->source($video, 1, false);
            $generation = StreamingFixtures::uuid();
            $db->update('video_source', ['processing_generation' => $generation], ['id' => $source['id']]);
            $track = $fixtures->track($video, $source, 'subtitle', 3);
            $audio = $fixtures->track($video, $source, 'audio', 1);
            $db->update('video_track', ['processing_status' => 'pending', 'playback_storage_key' => null], ['id' => $track]);
            $writer = static::getContainer()->get(MediaJobWriter::class);
            $id = $this->job($db, $writer, $video, $source, $generation, $track);
            $running = $db->transactional(fn() => $writer->create($source['publicId'], $video['publicId'], $generation, 'prepare_video', null, []));
            $db->update('media_job', ['status' => 'running'], ['public_id' => $running]);
            $retry = static::getContainer()->get(MediaJobRetry::class);
            $newId = $retry->retry($id);
            self::assertNotSame($id, $newId);
            self::assertSame('failed', $db->fetchOne('SELECT status FROM media_job WHERE public_id = ?', [$id]));
            self::assertSame('running', $db->fetchOne('SELECT status FROM media_job WHERE public_id = ?', [$running]));
            self::assertSame('ready', $db->fetchOne('SELECT processing_status FROM video_track WHERE id = ?', [$audio]));
            self::assertSame('pending', $db->fetchOne('SELECT status FROM media_job WHERE public_id = ?', [$newId]));
            self::assertSame(1, (int) $db->fetchOne('SELECT COUNT(*) FROM outbox_event WHERE deduplication_key = ?', ['media-dispatch:'.$newId.':0']));
            try { $retry->retry($id); self::fail('Duplicate accepted'); } catch (\DomainException $e) { self::assertSame('media.retry_conflict', $e->getMessage()); }
            $claim = static::getContainer()->get(MediaJobCoordinator::class)->claim($newId, 'prepare_subtitle');
            self::assertNotNull($claim); self::assertSame($track, $claim->trackId);
            self::assertSame($generation, $claim->generation);
            self::assertSame(1, (int) $db->fetchOne('SELECT attempts FROM media_job WHERE public_id = ?', [$newId]));
        } finally { $fixtures->cleanup(); }
    }

    public function testUnsupportedAndStaleGenerationDoNotEnqueue(): void
    {
        static::bootKernel();
        $em = static::getContainer()->get(EntityManagerInterface::class); $db = $em->getConnection();
        $fixtures = new StreamingFixtures($db, $em);
        try {
            $video = $fixtures->video(); $source = $fixtures->source($video, 1, false); $generation = StreamingFixtures::uuid();
            $db->update('video_source', ['processing_generation' => $generation], ['id' => $source['id']]);
            $track = $fixtures->track($video, $source, 'subtitle', 3);
            $db->update('video_track', ['processing_status' => 'pending', 'playback_storage_key' => null, 'codec' => 'dvd_subtitle'], ['id' => $track]);
            $id = $this->job($db, static::getContainer()->get(MediaJobWriter::class), $video, $source, $generation, $track, 'dvd_subtitle');
            $retry = static::getContainer()->get(MediaJobRetry::class);
            foreach (['media.subtitle_codec_unsupported', 'media.retry_conflict'] as $reason) {
                if ($reason === 'media.retry_conflict') $db->update('video_source', ['processing_generation' => StreamingFixtures::uuid()], ['id' => $source['id']]);
                try { $retry->retry($id); self::fail('Invalid retry accepted'); } catch (\DomainException $e) { self::assertSame($reason, $e->getMessage()); }
            }
            self::assertSame(1, (int) $db->fetchOne('SELECT COUNT(*) FROM media_job WHERE video_public_id = ?', [$video['publicId']]));
        } finally { $fixtures->cleanup(); }
    }

    public function testHttpPermissionsAndRetryResponse(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class); $db = $em->getConnection();
        $fixtures = new StreamingFixtures($db, $em);
        try {
            $video = $fixtures->video(); $source = $fixtures->source($video, 1, false); $generation = StreamingFixtures::uuid();
            $db->update('video_source', ['processing_generation' => $generation], ['id' => $source['id']]);
            $track = $fixtures->track($video, $source, 'subtitle', 3);
            $db->update('video_track', ['processing_status' => 'pending', 'playback_storage_key' => null], ['id' => $track]);
            $id = $this->job($db, static::getContainer()->get(MediaJobWriter::class), $video, $source, $generation, $track);
            $path = '/api/admin/processing/'.$id.'/retry';
            $client->request('POST', $path); self::assertResponseStatusCodeSame(401);
            foreach (['ROLE_USER', 'ROLE_ADMIN', 'ROLE_SUPER_USER'] as $role) {
                $user = $fixtures->user()->setRoles([$role]); $em->flush();
                $client->jsonRequest('POST', '/api/login', ['email' => $user->getEmail(), 'password' => 'Regression-42!']);
                self::assertResponseIsSuccessful();
                $token = json_decode($client->getResponse()->getContent(), true)['token'];
                $client->request('POST', $path, server: ['HTTP_AUTHORIZATION' => 'Bearer '.$token]);
                self::assertResponseStatusCodeSame(match($role) { 'ROLE_USER' => 403, 'ROLE_ADMIN' => 200, default => 409 });
                if ($role === 'ROLE_ADMIN') {
                    $data = json_decode($client->getResponse()->getContent(), true)['data'];
                    self::assertSame('pending', $data['status']); self::assertNotSame($id, $data['jobPublicId']);
                }
            }
        } finally { $fixtures->cleanup(); }
    }

    public function testRecoveryPermissionsLeaseValidationAndExhaustion(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class); $db = $em->getConnection();
        $fixtures = new StreamingFixtures($db, $em);
        try {
            $video = $fixtures->video(); $source = $fixtures->source($video, 1, false); $generation = StreamingFixtures::uuid();
            $db->update('video_source', ['processing_generation' => $generation], ['id' => $source['id']]);
            $track = $fixtures->track($video, $source, 'subtitle', 3);
            $db->update('video_track', ['processing_status' => 'pending', 'playback_storage_key' => null], ['id' => $track]);
            $id = $this->job($db, static::getContainer()->get(MediaJobWriter::class), $video, $source, $generation, $track);
            $db->update('media_job', ['status'=>'pending','attempts'=>0], ['public_id'=>$id]);
            $claim = static::getContainer()->get(MediaJobCoordinator::class)->claim($id, 'prepare_subtitle');
            self::assertNotNull($claim);
            $path = '/api/admin/processing/'.$id.'/recover';
            $client->request('POST',$path); self::assertResponseStatusCodeSame(401);
            $headers = [];
            foreach (['ROLE_USER','ROLE_SUPER_USER'] as $role) {
                $user=$fixtures->user()->setRoles([$role]);$em->flush();
                $client->jsonRequest('POST','/api/login',['email'=>$user->getEmail(),'password'=>'Regression-42!']);
                self::assertResponseIsSuccessful();
                $headers=['HTTP_AUTHORIZATION'=>'Bearer '.json_decode($client->getResponse()->getContent(),true)['token']];
                $client->request('POST',$path,server:$headers);
                self::assertResponseStatusCodeSame($role==='ROLE_USER'?403:409); // Un lease sano no se toca.
            }
            self::assertSame('running',$db->fetchOne('SELECT status FROM media_job WHERE public_id=?',[$id]));
            $db->executeStatement('UPDATE media_job SET locked_until=DATE_SUB(CURRENT_TIMESTAMP,INTERVAL 5 SECOND) WHERE public_id=?',[$id]);
            $client->request('POST',$path,server:$headers);self::assertResponseIsSuccessful();
            $body=json_decode($client->getResponse()->getContent(),true);
            self::assertSame(['jobPublicId'=>$id,'status'=>'retry'],$body['data']);
            self::assertNull($db->fetchOne('SELECT claim_token FROM media_job WHERE public_id=?',[$id]));
            self::assertSame(1,(int)$db->fetchOne('SELECT COUNT(*) FROM outbox_event WHERE deduplication_key=?',['media-dispatch:'.$id.':1']));
            try { static::getContainer()->get(MediaJobCoordinator::class)->heartbeat($claim);self::fail('Old owner accepted'); }
            catch (\App\Exception\MediaClaimLostException) { self::assertTrue(true); }
            $client->request('POST',$path,server:$headers);self::assertResponseStatusCodeSame(409);
            $db->update('media_job',['status'=>'running','attempts'=>3,'locked_until'=>'2000-01-01 00:00:00'],['public_id'=>$id]);
            $client->request('POST',$path,server:$headers);self::assertResponseIsSuccessful();
            self::assertSame('failed',json_decode($client->getResponse()->getContent(),true)['data']['status']);
            $db->update('video_source',['processing_generation'=>StreamingFixtures::uuid()],['id'=>$source['id']]);
            $db->update('media_job',['status'=>'running','attempts'=>1],['public_id'=>$id]);
            $client->request('POST',$path,server:$headers);self::assertResponseIsSuccessful();
            self::assertSame('cancelled',json_decode($client->getResponse()->getContent(),true)['data']['status']);
            $client->request('POST','/api/admin/processing/'.StreamingFixtures::uuid().'/recover',server:$headers);self::assertResponseStatusCodeSame(404);
        } finally { $fixtures->cleanup(); }
    }
}
