<?php
declare(strict_types=1);

// Sólo preparar claves efímeras del entorno aislado; no ejecuta tests ni migra BD.
if (getenv('REGRESSION_INFRASTRUCTURE') !== '1' || getenv('APP_ENV') !== 'test') {
    throw new RuntimeException('Run this script only in compose.regression.yaml.');
}
$root = dirname(__DIR__, 2).'/var/regression-jwt';
if (!is_dir($root) && !mkdir($root, 0700, true)) { throw new RuntimeException('Cannot create JWT directory.'); }
if (!is_file($root.'/private.pem') || !is_file($root.'/public.pem')) {
    $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
    if ($key === false || !openssl_pkey_export($key, $private, 'regression-only-passphrase')) { throw new RuntimeException('Cannot generate regression JWT key.'); }
    $details = openssl_pkey_get_details($key);
    if ($details === false) { throw new RuntimeException('Cannot export regression JWT public key.'); }
    file_put_contents($root.'/private.pem', $private);
    file_put_contents($root.'/public.pem', $details['key']);
    chmod($root.'/private.pem', 0600);
}
echo "Claves de pruebas preparadas en el volumen regression_var.\n";
