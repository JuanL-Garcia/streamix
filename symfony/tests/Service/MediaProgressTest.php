<?php
namespace App\Tests\Service;
use App\Service\{FfmpegProgressParser,MediaProgressStore,MediaProcessRunner};
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
final class MediaProgressTest extends TestCase
{
 public function testChunkedOutputAndEnd(): void {
  $parser=new FfmpegProgressParser();$reports=[];
  $report=function($data) use (&$reports) {$reports[]=$data;};
  $parser->push("out_time_u",$report);$parser->push("s=12500000\nprogress=continue\n",$report);
  $parser->push("out_time_us=N/A\nprogress=end\n",$report);
  self::assertSame(12.5,$reports[0]['outTimeSeconds']); self::assertSame('processing',$reports[0]['phase']);
  self::assertArrayNotHasKey('outTimeSeconds',$reports[1]);self::assertSame('verifying',$reports[1]['phase']);
 }
 public function testAttemptIsolationAndCacheFailure(): void {
  $cache=new ArrayAdapter();$store=new MediaProgressStore($cache);
  $store->save('job','old',['outTimeSeconds'=>70]);$store->save('job','new',['outTimeSeconds'=>2]);
  self::assertSame(2,$store->read('job','new')['outTimeSeconds']);
  self::assertSame(70,$store->read('job','old')['outTimeSeconds']);self::assertNull($store->read('job',null));
  $broken=$this->createStub(\Psr\Cache\CacheItemPoolInterface::class);
  $broken->method('getItem')->willThrowException(new \RuntimeException('offline'));
  $safe=new MediaProgressStore($broken);$safe->save('job','token',[]);self::assertNull($safe->read('job','token'));
 }
 public function testLongReportsDoNotAccumulateAndHeartbeatContinues(): void {
  $reports=0;$runner=new MediaProcessRunner();
  $result=$runner->run([PHP_BINARY,'-r','for($i=0;$i<10000;$i++)echo "out_time_us=1000000\\nprogress=continue\\n";','--','-progress'],
   sys_get_temp_dir(),function(?array $data=null)use(&$reports){if($data!==null)$reports++;},10,100);
  self::assertSame('',$result);self::assertSame(10000,$reports);
 }
 public function testRealFfmpegProgressWithSyntheticVideo(): void {
  if (!is_executable('/usr/bin/ffmpeg')) self::markTestSkipped('FFmpeg unavailable');
  $reports=[];(new MediaProcessRunner())->run(['/usr/bin/ffmpeg','-hide_banner','-loglevel','error',
   '-f','lavfi','-i','color=size=32x32:rate=5:duration=1','-progress','pipe:1','-stats_period','5','-f','null','-'],
   sys_get_temp_dir(),function(?array $report=null)use(&$reports){if($report!==null)$reports[]=$report;},10);
  self::assertNotEmpty($reports);self::assertSame('verifying',end($reports)['phase']);
  self::assertGreaterThanOrEqual(0.5,end($reports)['outTimeSeconds']);
 }
}
