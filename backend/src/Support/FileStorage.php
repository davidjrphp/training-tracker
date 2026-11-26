<?php

declare(strict_types=1);

namespace App\Support;

use App\Core\ValidationException;

/**
 * Stores uploaded files under backend/storage (a persistent Docker volume in production).
 * Files are saved under random names; the original name is kept in the database only.
 */
final class FileStorage
{
    public const MAX_BYTES = 25 * 1024 * 1024;

    /** Allowed pre-reading types: extension => accepted MIME types. */
    private const PREREADING_TYPES = [
        'pdf' => ['application/pdf'],
        'doc' => ['application/msword', 'application/octet-stream'],
        'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/octet-stream'],
        'ppt' => ['application/vnd.ms-powerpoint', 'application/octet-stream'],
        'pptx' => ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', 'application/octet-stream'],
        'xls' => ['application/vnd.ms-excel', 'application/octet-stream'],
        'xlsx' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/octet-stream'],
        'txt' => ['text/plain'],
        'jpg' => ['image/jpeg'],
        'jpeg' => ['image/jpeg'],
        'png' => ['image/png'],
        'mp4' => ['video/mp4'],
        'mp3' => ['audio/mpeg'],
    ];

    public static function root(): string
    {
        return dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'storage';
    }

    /**
     * Validates and moves an uploaded pre-reading file.
     *
     * @param array{name: string, type: string, tmp_name: string, error: int, size: int} $upload
     * @return array{storage_path: string, original_name: string, mime_type: string, file_size: int}
     */
    public static function storePrereading(array $upload, int $cohortId): array
    {
        $error = (int) ($upload['error'] ?? UPLOAD_ERR_NO_FILE);

        if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) {
            throw new ValidationException('The file is too large.', ['file' => 'Files can be at most 25 MB.']);
        }

        if ($error !== UPLOAD_ERR_OK || ! is_uploaded_file((string) $upload['tmp_name'])) {
            throw new ValidationException('The upload failed.', ['file' => 'The file could not be uploaded. Please try again.']);
        }

        $size = (int) $upload['size'];

        if ($size <= 0 || $size > self::MAX_BYTES) {
            throw new ValidationException('The file is too large.', ['file' => 'Files can be at most 25 MB.']);
        }

        $originalName = trim(basename(str_replace('\\', '/', (string) $upload['name'])));
        $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
        $detected = function_exists('mime_content_type') ? (mime_content_type((string) $upload['tmp_name']) ?: '') : '';

        if (! isset(self::PREREADING_TYPES[$extension])
            || ($detected !== '' && ! in_array($detected, self::PREREADING_TYPES[$extension], true))) {
            throw new ValidationException('Unsupported file type.', [
                'file' => 'Upload a PDF, Word, PowerPoint, Excel, text, image, MP3 or MP4 file.',
            ]);
        }

        $relativeDir = 'prereading' . DIRECTORY_SEPARATOR . $cohortId;
        $absoluteDir = self::root() . DIRECTORY_SEPARATOR . $relativeDir;

        if (! is_dir($absoluteDir) && ! mkdir($absoluteDir, 0775, true) && ! is_dir($absoluteDir)) {
            throw new \RuntimeException('Storage directory is not writable.');
        }

        $storedName = bin2hex(random_bytes(16)) . '.' . $extension;

        if (! move_uploaded_file((string) $upload['tmp_name'], $absoluteDir . DIRECTORY_SEPARATOR . $storedName)) {
            throw new \RuntimeException('The uploaded file could not be saved.');
        }

        return [
            'storage_path' => str_replace(DIRECTORY_SEPARATOR, '/', $relativeDir . '/' . $storedName),
            'original_name' => mb_substr($originalName, 0, 255),
            'mime_type' => $detected !== '' ? $detected : (self::PREREADING_TYPES[$extension][0] ?? 'application/octet-stream'),
            'file_size' => $size,
        ];
    }

    /** Absolute path for a stored relative path, or null if it is missing / escapes storage. */
    public static function absolute(?string $relativePath): ?string
    {
        if ($relativePath === null || $relativePath === '' || str_contains($relativePath, '..')) {
            return null;
        }

        $path = self::root() . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relativePath);

        return is_file($path) ? $path : null;
    }

    public static function delete(?string $relativePath): void
    {
        $path = self::absolute($relativePath);

        if ($path !== null) {
            @unlink($path);
        }
    }
}
