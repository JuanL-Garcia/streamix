<?php
declare(strict_types=1);

use App\Kernel;
use Doctrine\DBAL\DriverManager;
use Symfony\Component\Process\Process;

require dirname(__DIR__).'/bootstrap.php';

if (getenv('REGRESSION_INFRASTRUCTURE') !== '1' || getenv('APP_ENV') !== 'test') {
    throw new RuntimeException('Use compose.regression.yaml with APP_ENV=test.');
}
$kernel = new Kernel('test', true);
$kernel->boot();
$admin = $kernel->getContainer()->get('doctrine')->getConnection();
$params = $admin->getParams();
if ($admin->fetchOne('SELECT DATABASE()') !== 'streaming_test'
    || ($params['host'] ?? null) !== 'mysql' || ($params['user'] ?? null) !== 'root'
    || ($params['password'] ?? null) !== 'regression-local-only') {
    throw new LogicException('Refusing to run outside the isolated regression database.');
}
$root = dirname(__DIR__, 2);
$check = static function (bool $condition, string $message): void {
    if (!$condition) { throw new RuntimeException($message); }
};
$run = static function (string $base, array $arguments, bool $success = true) use ($root, $check): void {
    $process = new Process([PHP_BINARY, 'bin/console', ...$arguments, '--env=test', '--no-interaction'], $root, [
        'DATABASE_URL' => "mysql://root:regression-local-only@mysql:3306/$base?serverVersion=8.0.0&charset=utf8mb4",
        'TEST_TOKEN' => '',
    ]);
    $process->setTimeout(180);
    $process->run();
    $output = $process->getOutput().$process->getErrorOutput();
    $check($process->isSuccessful() === $success, $output);
    if (!$success) {
        $check(str_contains($output, 'Legacy user.role is not represented'), 'Unexpected migration failure: '.$output);
    }
};
try {
    foreach (['empty', 'legacy'] as $scenario) {
        $base = 'migration_check_'.bin2hex(random_bytes(6));
        $database = $base.'_test';
        // Generated identifier only; never reuse or drop an existing database.
        $admin->executeStatement("CREATE DATABASE `$database` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        $db = null;
        try {
            $connectionParams = $params;
            unset($connectionParams['url']);
            $connectionParams['dbname'] = $database;
            $db = DriverManager::getConnection($connectionParams);
            if ($scenario === 'legacy') {
                $run($base, ['doctrine:migrations:migrate', 'DoctrineMigrations\\Version20260401201015']);
                $db->executeStatement("INSERT INTO user (id,email,roles,password,username,role,theme,language,created_at,updated_at,is_verified)
                    VALUES (1,'migration@example.invalid','[\"ROLE_USER\"]','fixture','Migration','ROLE_ADMIN','dark','es',NOW(),NOW(),1)");
                $db->executeStatement("INSERT INTO series (id,title,description,age_rating,created_at,updated_at,is_published)
                    VALUES (1,'Serie histórica','Descripción original',0,NOW(),NOW(),1)");
                $db->executeStatement("INSERT INTO season (id,name,season_number,series_id) VALUES (1,'Temporada uno',1,1)");
                $db->executeStatement("INSERT INTO video (id,title,description,filepath,duration,created_at,updated_at,season_id,episode_number)
                    VALUES (1,'Video histórico','Texto del video','fixture.mp4',600,NOW(),NOW(),1,1)");
                $db->executeStatement("INSERT INTO tag (id,name,created_at,updated_at) VALUES (1,'Drama',NOW(),NOW()),(2,'Acción',NOW(),NOW())");
                $db->executeStatement("INSERT INTO progress (id,user_id,video_id,progress_seconds,completed,created_at,updated_at)
                    VALUES (1,1,1,120,0,NOW(),NOW())");
                $db->executeStatement('INSERT INTO video_tag (video_id,tag_id) VALUES (1,1)');
                $run($base, ['doctrine:migrations:migrate', 'DoctrineMigrations\\Version20260428062242'], false);
                $check($db->fetchOne('SELECT role FROM user WHERE id=1') === 'ROLE_ADMIN', 'Failed preflight lost the legacy role.');
                $db->executeStatement("UPDATE user SET roles='[\"ROLE_USER\",\"ROLE_ADMIN\"]' WHERE id=1");
                // Historical installations created these tables outside migrations.
                foreach (['series_tag', 'series_tag_aggregated'] as $table) {
                    $seriesIndex = $table === 'series_tag' ? 'IDX_91B6784E5278319C' : 'idx_sta_series';
                    $tagIndex = $table === 'series_tag' ? 'fk_series_tag_tag' : 'idx_sta_tag';
                    $db->executeStatement("CREATE TABLE $table (series_id INT NOT NULL,tag_id INT NOT NULL,
                        PRIMARY KEY(series_id,tag_id),INDEX $seriesIndex(series_id),INDEX $tagIndex(tag_id),
                        FOREIGN KEY(series_id) REFERENCES series(id) ON DELETE CASCADE,
                        FOREIGN KEY(tag_id) REFERENCES tag(id) ON DELETE CASCADE)
                        DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                    $db->executeStatement("INSERT INTO $table VALUES (1,2)");
                }
            }
            $run($base, ['doctrine:migrations:migrate']);
            $run($base, ['doctrine:schema:validate']);
            $versions = $db->fetchFirstColumn('SELECT version FROM doctrine_migration_versions ORDER BY version');
            $check(count($versions) === count(glob($root.'/migrations/Version*.php')), 'Not all migrations were registered.');
            $run($base, ['doctrine:migrations:migrate']);
            $check($versions === $db->fetchFirstColumn('SELECT version FROM doctrine_migration_versions ORDER BY version'), 'Repeat migration changed history.');
            $check((int) $db->fetchOne('SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?', [$database]) === 2, 'Missing ownership triggers.');
            if ($scenario === 'legacy') {
                $check($db->fetchOne('SELECT title FROM series_translation WHERE series_id=1') === 'Serie histórica', 'Lost series translation.');
                $check($db->fetchOne('SELECT title FROM video_translation WHERE video_id=1') === 'Video histórico', 'Lost video translation.');
                $check($db->fetchOne('SELECT name FROM season_translation WHERE season_id=1') === 'Temporada uno', 'Lost season translation.');
                $check((int) $db->fetchOne('SELECT progress_seconds FROM progress WHERE id=1') === 120, 'Lost progress.');
                $check($db->fetchFirstColumn('SELECT code FROM tag ORDER BY id') === ['tag_1','tag_2'], 'Tag backfill collided.');
                $check((int) $db->fetchOne('SELECT COUNT(*) FROM tag_translation') === 2, 'Lost tag translations.');
                foreach (['series_tag', 'series_tag_aggregated', 'video_tag'] as $table) {
                    $check((int) $db->fetchOne("SELECT COUNT(*) FROM $table") === 1, 'Lost tag relationships.');
                }
                $check(strlen((string) $db->fetchOne('SELECT public_id FROM video WHERE id=1')) === 36, 'Missing video UUID.');
                $check(in_array('ROLE_ADMIN', json_decode($db->fetchOne('SELECT roles FROM user WHERE id=1'), true), true), 'Lost authorization role.');
            }
            echo "[OK] $scenario: full history, matching schema, repeat execution and data checks.\n";
        } finally {
            $db?->close();
            // Only the random database successfully created by this iteration.
            $admin->executeStatement("DROP DATABASE `$database`");
        }
    }
} finally {
    $kernel->shutdown();
}
