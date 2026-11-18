<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use PDO;

final class PasswordResetRepository
{
    public function __construct(
        private readonly PDO $db,
    ) {
    }

    public function create(int $userId, string $tokenHash, string $expiresAt): int
    {
        $this->deleteUnusedForUser($userId);

        $statement = $this->db->prepare(
            'INSERT INTO user_password_resets (user_id, token_hash, attempt_count, expires_at)
             VALUES (:user_id, :token_hash, 0, :expires_at)'
        );

        $statement->execute([
            'user_id' => $userId,
            'token_hash' => $tokenHash,
            'expires_at' => $expiresAt,
        ]);

        return (int) $this->db->lastInsertId();
    }

    public function findValidByTokenHash(string $tokenHash): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM user_password_resets
             WHERE token_hash = :token_hash
               AND used_at IS NULL
               AND expires_at > CURRENT_TIMESTAMP
             LIMIT 1'
        );

        $statement->execute([
            'token_hash' => $tokenHash,
        ]);

        $reset = $statement->fetch();

        return is_array($reset) ? $reset : null;
    }

    public function findLatestValidForUser(int $userId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM user_password_resets
             WHERE user_id = :user_id
               AND used_at IS NULL
               AND expires_at > CURRENT_TIMESTAMP
             ORDER BY id DESC
             LIMIT 1'
        );

        $statement->execute([
            'user_id' => $userId,
        ]);

        $reset = $statement->fetch();

        return is_array($reset) ? $reset : null;
    }

    public function markUsed(int $id): void
    {
        $statement = $this->db->prepare(
            'UPDATE user_password_resets
             SET used_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );

        $statement->execute(['id' => $id]);
    }

    public function incrementAttempt(int $id): void
    {
        $statement = $this->db->prepare(
            'UPDATE user_password_resets
             SET attempt_count = attempt_count + 1,
                 last_attempt_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );

        $statement->execute(['id' => $id]);
    }

    public function deleteUnusedForUser(int $userId): void
    {
        $statement = $this->db->prepare(
            'DELETE FROM user_password_resets
             WHERE user_id = :user_id
               AND used_at IS NULL'
        );

        $statement->execute(['user_id' => $userId]);
    }

    public function deleteById(int $id): void
    {
        $statement = $this->db->prepare(
            'DELETE FROM user_password_resets
             WHERE id = :id
             LIMIT 1'
        );

        $statement->execute(['id' => $id]);
    }
}
