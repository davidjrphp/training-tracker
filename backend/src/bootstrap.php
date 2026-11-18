<?php

declare(strict_types=1);

use App\Support\Env;

spl_autoload_register(static function (string $class): void {
    $prefix = 'App\\';
    $baseDir = __DIR__ . '/';

    if (strncmp($class, $prefix, strlen($prefix)) !== 0) {
        return;
    }

    $relativeClass = substr($class, strlen($prefix));
    $file = $baseDir . str_replace('\\', '/', $relativeClass) . '.php';

    if (is_file($file)) {
        require $file;
    }
});

Env::load(dirname(__DIR__));

date_default_timezone_set(Env::get('APP_TIMEZONE', 'UTC') ?? 'UTC');

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_name(Env::get('SESSION_NAME', 'HLTTSSESSID'));
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => Env::bool('SESSION_SECURE_COOKIE', false),
        'httponly' => true,
        'samesite' => Env::get('SESSION_SAME_SITE', 'Lax'),
    ]);
    session_start();
}
