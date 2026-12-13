<?php

declare(strict_types=1);

// Router del servidor de pruebas: nunca se monta en desarrollo/producción.
if (getenv('AUTH_E2E') !== '1' || getenv('APP_ENV') !== 'test' || getenv('REGRESSION_INFRASTRUCTURE') !== '1') {
    http_response_code(503);
    exit;
}
header('X-Streamix-Test-Environment: auth-e2e');
if (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) === '/_e2e/health') {
    require dirname(__DIR__) . '/bootstrap.php';
    $kernel = new App\Kernel('test', true);
    $kernel->boot();
    $db = $kernel->getContainer()->get('doctrine')->getConnection();
    $params = $db->getParams();
    $database = $db->fetchOne('SELECT DATABASE()');
    if ($database !== 'streaming_test' || ($params['host'] ?? '') !== 'mysql') {
        http_response_code(503);
        exit;
    }
    header('Content-Type: application/json');
    echo json_encode(['environment' => 'auth-e2e', 'database' => $database]);
    $kernel->shutdown();
    return;
}
require dirname(__DIR__, 2) . '/public/index.php';
