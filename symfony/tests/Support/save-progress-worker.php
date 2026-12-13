<?php
declare(strict_types=1);

// Proceso auxiliar de la prueba de concurrencia, no un comando de producción.
require dirname(__DIR__).'/bootstrap.php';

use App\DTO\Playback\SavePlaybackProgressDTO;
use App\Entity\User;
use App\Kernel;
use App\Service\{OutboxWriter, PlaybackProgressService};
use App\Tests\Support\StreamingFixtures;

$kernel = new Kernel('test', true);
try {
    $kernel->boot();
    $registry = $kernel->getContainer()->get('doctrine');
    $db = $registry->getConnection();
    StreamingFixtures::guard($db);
    $input = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
    $user = $registry->getManager()->find(User::class, $input['userId']);
    if (!$user instanceof User) { throw new RuntimeException('Fixture user missing.'); }
    echo 'READY:'.$db->fetchOne('SELECT CONNECTION_ID()')."\n";
    flush();
    $result = (new PlaybackProgressService($db, new OutboxWriter($db)))->save(
        $user, $input['session'], SavePlaybackProgressDTO::fromArray([
            'sourcePublicId' => $input['source'], 'sequence' => 1,
            'positionSeconds' => $input['position'], 'completed' => false,
        ]), false
    );
    echo 'RESULT:'.json_encode($result, JSON_THROW_ON_ERROR)."\n";
} catch (Throwable $error) {
    fwrite(STDERR, $error::class.': '.$error->getMessage()."\n");
    exit(1);
} finally {
    $kernel->shutdown();
}
