<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use PDO;

final class RememberTokenRepository
{
    public function __construct(
        private readonly PDO $db,
    ) {
    }

    public function create(
        int $userId,
        string $tokenHash,
        string $expiresAt,
        ?string $userAgent,
        ?string $ipAddress
    ): void {
        $statement = $this->db->prepare(
            'INSERT INTO user_remember_tokens (
                user_id,
                token_hash,
                user_agent,
                ip_address,
                expires_at
             ) VALUES (
                :user_id,
                :token_hash,
                :user_agent,
                :ip_address,
                :expires_at
             )'
        );

        $statement->execute([
            'user_id' => $userId,
            'token_hash' => $tokenHash,
            'user_agent' => $userAgent,
            'ip_address' => $ipAddress,
            'expires_at' => $expiresAt,
        ]);
    }

    public function findValidByHash(string $tokenHash): ?array
    {
        $statement = $this->db->prepare(
            'SELECT *
             FROM user_remember_tokens
             WHERE token_hash = :token_hash
               AND expires_at > CURRENT_TIMESTAMP
             LIMIT 1'
        );

        $statement->execute([
            'token_hash' => $tokenHash,
        ]);

        $row = $statement->fetch();

        return is_array($row) ? $row : null;
    }

    public function touch(int $id): void
    {
        $statement = $this->db->prepare(
            'UPDATE user_remember_tokens
             SET last_used_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );

        $statement->execute(['id' => $id]);
    }

    public function deleteByHash(string $tokenHash): void
    {
        $statement = $this->db->prepare(
            'DELETE FROM user_remember_tokens
             WHERE token_hash = :token_hash'
        );

        $statement->execute(['token_hash' => $tokenHash]);
    }

    public function deleteByUserId(int $userId): void
    {
        $statement = $this->db->prepare(
            'DELETE FROM user_remember_tokens
             WHERE user_id = :user_id'
        );

        $statement->execute(['user_id' => $userId]);
    }
}
