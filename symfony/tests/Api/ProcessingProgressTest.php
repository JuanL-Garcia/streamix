<?php
namespace App\Tests\Api;
use App\Entity\MediaJob;
use App\Tests\Support\StreamingFixtures;
use App\Service\MediaProgressStore;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
final class ProcessingProgressTest extends WebTestCase
{
 public function testGlobalSummaryWindowLogicalRetriesAndHeartbeat():void {
  $client=static::createClient();$client->disableReboot();
  $em=static::getContainer()->get(EntityManagerInterface::class);$db=$em->getConnection();$f=new StreamingFixtures($db,$em);
  try {
   $user=$f->user()->setRoles(['ROLE_ADMIN']);$em->flush();
   $client->jsonRequest('POST','/api/login',['email'=>$user->getEmail(),'password'=>'Regression-42!']);
   $token=json_decode($client->getResponse()->getContent(),true)['token'];$headers=['HTTP_AUTHORIZATION'=>'Bearer '.$token];
   $client->request('GET','/api/admin/processing?limit=50',server:$headers);
   self::assertResponseIsSuccessful();$baseline=json_decode($client->getResponse()->getContent(),true)['summary'];
   $video=$f->video();$db->update('video',['thumbnail'=>'/test-thumbnail.jpg'],['id'=>$video['id']]);$source=$f->source($video,1,false);$gen=StreamingFixtures::uuid();
   $db->update('video_source',['processing_generation'=>$gen],['id'=>$source['id']]);
   $audio=$f->track($video,$source,'audio',1);$sub=$f->track($video,$source,'subtitle',3);$oldsub=$f->track($video,$source,'subtitle',4);
   $create=function($stage,$status,$track=null,$old=false)use($db,$source,$video,$gen) {
    $id=StreamingFixtures::uuid();$date=$old?'2000-01-01 00:00:00':gmdate('Y-m-d H:i:s');
    $db->insert('media_job',['public_id'=>$id,'source_public_id'=>$source['publicId'],'video_public_id'=>$video['publicId'],
     'stage'=>$stage,'status'=>$status,'track_id'=>$track,'input_metadata'=>json_encode(['generation'=>$gen]),'deduplication_key'=>$id,
     'attempts'=>1,'created_at'=>$date,'updated_at'=>$date]);
    return $id;
   };
   $running=$create('prepare_video','running',null,true);$claim=StreamingFixtures::uuid();
   $db->executeStatement("UPDATE media_job SET claim_token=?,locked_until=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 120 SECOND),heartbeat_at=DATE_SUB(CURRENT_TIMESTAMP,INTERVAL 60 SECOND) WHERE public_id=?",[$claim,$running]);
   $create('prepare_audio','succeeded',$audio);
   $original=$create('prepare_subtitle','failed',$sub,true);
   $latest=$create('prepare_subtitle','pending',$sub);
   $old=$create('prepare_subtitle','failed',$oldsub,true);
   $create('extract_audio','failed',$audio);
   $create('cleanup_source','failed',null,true);
   static::getContainer()->get(MediaProgressStore::class)->save($running,$claim,['outTimeSeconds'=>600,'phase'=>'verifying','lastAdvanceAt'=>gmdate(DATE_ATOM),'reportedAt'=>gmdate(DATE_ATOM)]);
   $client->request('GET','/api/admin/processing?limit=50',server:$headers);self::assertResponseIsSuccessful();
   $body=json_decode($client->getResponse()->getContent(),true);$summary=$body['summary'];
   self::assertSame($baseline['total']+5,$summary['total']);
   self::assertSame($baseline['preparation']['total']+3,$summary['preparation']['total']);
   self::assertSame($baseline['preparation']['completed']+1,$summary['preparation']['completed']);
   $rows=array_column($body['data'],null,'id');
   self::assertArrayNotHasKey('job:'.$old,$rows);self::assertArrayNotHasKey('job:'.$original,$rows);
   self::assertArrayHasKey('job:'.$latest,$rows);self::assertStringStartsWith('2000-01-01',$rows['job:'.$latest]['createdAt']);
   $row=$rows['job:'.$running];self::assertSame('/test-thumbnail.jpg',$row['image']);self::assertSame('stale',$row['workerSignal']);self::assertSame(99,$row['progress']['percent']);
   self::assertSame('verifying',$row['progress']['phase']);
   self::assertSame((int)$db->fetchOne('SELECT UNIX_TIMESTAMP(heartbeat_at) FROM media_job WHERE public_id = ?',[$running]),strtotime($row['heartbeatAt']));self::assertArrayNotHasKey('claimToken',$row);
   $client->request('GET','/api/admin/processing?limit=1',server:$headers);self::assertResponseIsSuccessful();
   self::assertSame($summary,json_decode($client->getResponse()->getContent(),true)['summary']);
   $db->update('video',['thumbnail'=>null],['id'=>$video['id']]);
   $seasonId=$db->fetchOne('SELECT season_id FROM video WHERE id=?',[$video['id']]);
   $db->update('season',['poster'=>'/test-season.jpg'],['id'=>$seasonId]);
   $client->request('GET','/api/admin/processing?status=pending&limit=50',server:$headers);self::assertResponseIsSuccessful();
   $filtered=json_decode($client->getResponse()->getContent(),true);
   self::assertSame($summary,$filtered['summary']);self::assertSame($summary['byStatus']['pending'],$filtered['pagination']['total']);
   foreach($filtered['data'] as $item)self::assertContains($item['status'],['pending','retry','uploaded']);
   $filteredRows=array_column($filtered['data'],null,'id');self::assertSame('/test-season.jpg',$filteredRows['job:'.$latest]['image']);
   $client->request('GET','/api/admin/processing?status=invalid',server:$headers);self::assertResponseStatusCodeSame(400);
   $db->update('media_job',['status'=>'succeeded','updated_at'=>gmdate('Y-m-d H:i:s')],['public_id'=>$running]);
   $client->request('GET','/api/admin/processing?limit=50',server:$headers);self::assertResponseIsSuccessful();
   $rows=array_column(json_decode($client->getResponse()->getContent(),true)['data'],null,'id');
   self::assertSame(100,$rows['job:'.$running]['progress']['percent']);
  }finally{$f->cleanup();}
 }
}
