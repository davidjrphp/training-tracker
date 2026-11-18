<?php

declare(strict_types=1);

namespace App\Core;

final class Request
{
    public function __construct(
        private readonly string $method,
        private readonly string $path,
        private readonly array $query,
        private readonly array $body,
        private readonly array $files,
        private readonly array $headers,
        private readonly array $cookies,
    ) {
    }

    public static function fromGlobals(): self
    {
        $uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $scriptName = dirname($_SERVER['SCRIPT_NAME'] ?? '') ?: '';

        $rawInput = file_get_contents('php://input') ?: '';
        $decodedJson = json_decode($rawInput, true);
        $headers = function_exists('getallheaders') ? getallheaders() : [];

        if ($scriptName !== '/' && str_starts_with($uriPath, $scriptName)) {
            $uriPath = substr($uriPath, strlen($scriptName)) ?: '/';
        }

        return new self(
            method: $method,
            path: self::normalizePath($uriPath),
            query: $_GET,
            body: is_array($decodedJson) ? $decodedJson : $_POST,
            files: self::normalizeFiles($_FILES ?? []),
            headers: is_array($headers) ? $headers : [],
            cookies: $_COOKIE,
        );
    }

    private static function normalizeFiles(array $files): array
    {
        $normalized = [];

        foreach ($files as $field => $payload) {
            if (! is_array($payload) || ! isset($payload['name'])) {
                continue;
            }

            if (is_array($payload['name'])) {
                $normalized[$field] = [];
                $total = count($payload['name']);

                for ($index = 0; $index < $total; $index++) {
                    $normalized[$field][] = [
                        'name' => $payload['name'][$index] ?? '',
                        'type' => $payload['type'][$index] ?? '',
                        'tmp_name' => $payload['tmp_name'][$index] ?? '',
                        'error' => $payload['error'][$index] ?? UPLOAD_ERR_NO_FILE,
                        'size' => $payload['size'][$index] ?? 0,
                    ];
                }

                continue;
            }

            $normalized[$field] = [[
                'name' => $payload['name'] ?? '',
                'type' => $payload['type'] ?? '',
                'tmp_name' => $payload['tmp_name'] ?? '',
                'error' => $payload['error'] ?? UPLOAD_ERR_NO_FILE,
                'size' => $payload['size'] ?? 0,
            ]];
        }

        return $normalized;
    }

    private static function normalizePath(string $path): string
    {
        $trimmed = '/' . trim($path, '/');

        return $trimmed === '//' ? '/' : $trimmed;
    }

    public function method(): string
    {
        return $this->method;
    }

    public function path(): string
    {
        return $this->path;
    }

    public function query(): array
    {
        return $this->query;
    }

    public function body(): array
    {
        return $this->body;
    }

    public function files(string $key): array
    {
        $value = $this->files[$key] ?? [];

        return is_array($value) ? $value : [];
    }

    public function file(string $key): ?array
    {
        $files = $this->files($key);

        return $files[0] ?? null;
    }

    public function all(): array
    {
        return array_merge($this->query, $this->body);
    }

    public function input(string $key, mixed $default = null): mixed
    {
        return $this->body[$key] ?? $this->query[$key] ?? $default;
    }

    public function string(string $key, string $default = ''): string
    {
        $value = $this->input($key, $default);

        return is_string($value) ? trim($value) : $default;
    }

    public function boolean(string $key, bool $default = false): bool
    {
        $value = $this->input($key, $default);

        if (is_bool($value)) {
            return $value;
        }

        if (is_int($value)) {
            return $value === 1;
        }

        if (! is_string($value)) {
            return $default;
        }

        return in_array(strtolower($value), ['1', 'true', 'yes', 'on'], true);
    }

    public function header(string $key, ?string $default = null): ?string
    {
        foreach ($this->headers as $header => $value) {
            if (strcasecmp($header, $key) === 0) {
                return is_string($value) ? $value : $default;
            }
        }

        return $default;
    }

    public function cookie(string $key, ?string $default = null): ?string
    {
        $value = $this->cookies[$key] ?? $default;

        return is_string($value) ? $value : $default;
    }

    public function ipAddress(): ?string
    {
        $candidates = [
            $_SERVER['HTTP_X_FORWARDED_FOR'] ?? null,
            $_SERVER['HTTP_CLIENT_IP'] ?? null,
            $_SERVER['REMOTE_ADDR'] ?? null,
        ];

        foreach ($candidates as $candidate) {
            if (! is_string($candidate) || trim($candidate) === '') {
                continue;
            }

            $first = trim(explode(',', $candidate)[0] ?? '');

            if ($first !== '') {
                return $first;
            }
        }

        return null;
    }

    public function userAgent(): ?string
    {
        return $this->header('User-Agent');
    }
}
