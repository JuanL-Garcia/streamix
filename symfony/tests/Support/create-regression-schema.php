<?php
declare(strict_types=1);

use App\Kernel;
use Symfony\Component\Process\Process;

require dirname(__DIR__).'/bootstrap.php';

// Inicializa mediante migraciones reales, exclusivamente en el Compose aislado.
if (getenv('REGRESSION_INFRASTRUCTURE') !== '1' || getenv('APP_ENV') !== 'test') {
    throw new RuntimeException('Use only compose.regression.yaml with APP_ENV=test.');
}
$reset = in_array('--reset', $argv, true);
if (array_diff(array_slice($argv, 1), ['--reset']) !== []) {
    throw new InvalidArgumentException('Only --reset is supported.');
}

$kernel = new Kernel('test', true);
try {
    $kernel->boot();
    $registry = $kernel->getContainer()->get('doctrine');
    $em = $registry->getManager();
    $db = $em->getConnection();
    $params = $db->getParams();
    $database = (string) $db->fetchOne('SELECT DATABASE()');
    if ($database !== 'streaming_test'
        || ($params['host'] ?? null) !== 'mysql'
        || ($params['user'] ?? null) !== 'root'
        || ($params['password'] ?? null) !== 'regression-local-only'
    ) {
        throw new LogicException('Refusing to initialize a database outside the regression configuration.');
    }
    if ($db->isTransactionActive()) {
        throw new LogicException('Schema preparation requires no active transaction.');
    }
    $tables = $db->createSchemaManager()->listTableNames();
    if ($tables !== [] && !$reset) {
        throw new RuntimeException('The regression database is not empty. Use --reset only to discard its test data.');
    }

    if ($reset) {
        // Nombre constante y conexión comprobada: no interpolar nombres del usuario.
        $db->executeStatement('DROP DATABASE `streaming_test`');
        $db->executeStatement('CREATE DATABASE `streaming_test` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
        $db->close();
        // La siguiente operación reconecta usando los mismos parámetros verificados.
    }
    $process = new Process([PHP_BINARY, 'bin/console', 'doctrine:migrations:migrate', '--env=test', '--no-interaction'], dirname(__DIR__, 2));
    $process->setTimeout(180);
    $process->mustRun(static function (string $type, string $output): void { echo $output; });
    echo "Historial aplicado en streaming_test (entorno de regresión).\n";
} finally {
    $kernel->shutdown();
}
