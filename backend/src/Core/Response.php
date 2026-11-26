<?php

declare(strict_types=1);

namespace App\Core;

final class Response
{
    public static function json(array $payload, int $statusCode = 200): void
    {
        http_response_code($statusCode);
        header('Content-Type: application/json');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    /**
     * Streams a UTF-8 CSV download (with BOM so Excel opens it with the right encoding).
     *
     * @param list<string> $headers
     * @param iterable<array<int, mixed>> $rows
     */
    public static function csv(string $filename, array $headers, iterable $rows): void
    {
        $safeName = preg_replace('/[^A-Za-z0-9._-]+/', '-', $filename) ?: 'export.csv';

        http_response_code(200);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $safeName . '"');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

        $output = fopen('php://output', 'wb');

        if ($output === false) {
            return;
        }

        fwrite($output, "\xEF\xBB\xBF");
        fputcsv($output, $headers);

        foreach ($rows as $row) {
            fputcsv($output, array_map(
                static fn (mixed $value): string => self::csvCell($value),
                $row
            ));
        }

        fclose($output);
    }

    /**
     * Streams a stored file as a download.
     */
    public static function file(string $path, string $downloadName, ?string $mimeType = null): void
    {
        $safeName = preg_replace('/[^A-Za-z0-9._ ()-]+/', '-', $downloadName) ?: 'download';

        http_response_code(200);
        header('Content-Type: ' . ($mimeType ?: 'application/octet-stream'));
        header('Content-Length: ' . (string) filesize($path));
        header('Content-Disposition: attachment; filename="' . $safeName . '"; filename*=UTF-8\'\'' . rawurlencode($downloadName));
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: private, no-store');

        readfile($path);
    }

    private static function csvCell(mixed $value): string
    {
        if ($value === null) {
            return '';
        }

        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        $text = (string) $value;

        // Neutralise spreadsheet formula injection.
        if ($text !== '' && in_array($text[0], ['=', '+', '-', '@'], true) && ! is_numeric($text)) {
            return "'" . $text;
        }

        return $text;
    }

    public static function cookie(
        string $name,
        string $value,
        int $expiresAt,
        bool $secure = false
    ): void {
        setcookie($name, $value, [
            'expires' => $expiresAt,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    public static function clearCookie(string $name, bool $secure = false): void
    {
        setcookie($name, '', [
            'expires' => time() - 3600,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
}
