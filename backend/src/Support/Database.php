<?php

declare(strict_types=1);

namespace App\Support;

use App\Core\HttpException;
use PDO;
use PDOException;

final class Database
{
    private static ?PDO $connection = null;
    private static string $basePath = '';

    public static function setBasePath(string $basePath): void
    {
        self::$basePath = $basePath;
    }

    public static function connection(): PDO
    {
        if (self::$connection instanceof PDO) {
            return self::$connection;
        }

        $host = Env::get('DB_HOST', '172.16.20.9');
        $port = Env::get('DB_PORT', '33616');
        $database = Env::get('DB_DATABASE', 'healthy_learners_tts');
        $username = Env::get('DB_USERNAME');
        $password = Env::get('DB_PASSWORD');

        $missing = [];

        if ($host === null || trim($host) === '') {
            $missing[] = 'DB_HOST';
        }
        if ($port === null || trim($port) === '') {
            $missing[] = 'DB_PORT';
        }
        if ($database === null || trim($database) === '') {
            $missing[] = 'DB_DATABASE';
        }
        if ($username === null || trim($username) === '') {
            $missing[] = 'DB_USERNAME';
        }
        if ($password === null || trim($password) === '') {
            $missing[] = 'DB_PASSWORD';
        }

        if ($missing !== []) {
            throw new HttpException(
                'Database configuration is incomplete.',
                500,
                [
                    'hint' => 'Set all required DB_* variables in backend/.env.',
                    'missing' => implode(', ', $missing),
                ],
            );
        }

        try {
            self::$connection = new PDO(
                sprintf(
                    'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
                    $host,
                    $port,
                    $database
                ),
                $username,
                $password,
                [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                ],
            );

            $sessionTimezone = Env::get('DB_TIMEZONE', '+00:00') ?? '+00:00';
            self::$connection->exec(sprintf("SET time_zone = '%s'", addslashes($sessionTimezone)));
        } catch (PDOException $exception) {
            throw new HttpException(
                'Database connection failed.',
                500,
                [
                    'hint' => Env::bool('APP_DEBUG', false)
                        ? 'Verify host, port, credentials, grants, and network reachability.'
                        : '.',
                    'details' => Env::bool('APP_DEBUG', false)
                        ? $exception->getMessage()
                        : 'Database unavailable.',
                ],
            );
        }

        return self::$connection;
    }
}
