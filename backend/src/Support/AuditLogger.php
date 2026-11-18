<?php

declare(strict_types=1);

namespace App\Support;

use App\Core\Request;
use PDO;
use Throwable;

final class AuditLogger
{
    private ?bool $schemaReady = null;

    public function __construct(
        private readonly PDO $db,
    ) {
    }

    public static function make(): self
    {
        return new self(Database::connection());
    }

    public function log(
        Request $request,
        ?int $actorUserId,
        string $entityType,
        int|string|null $entityId,
        string $action,
        mixed $oldValues = null,
        mixed $newValues = null,
    ): void {
        if (! $this->schemaIsReady()) {
            return;
        }

        try {
            $statement = $this->db->prepare(
                'INSERT INTO audit_logs (
                    actor_user_id,
                    entity_type,
                    entity_id,
                    action,
                    old_values,
                    new_values,
                    ip_address,
                    user_agent
                 ) VALUES (
                    :actor_user_id,
                    :entity_type,
                    :entity_id,
                    :action,
                    :old_values,
                    :new_values,
                    :ip_address,
                    :user_agent
                 )'
            );

            $statement->execute([
                'actor_user_id' => $actorUserId,
                'entity_type' => $this->truncate($entityType, 100),
                'entity_id' => is_numeric((string) $entityId) ? (int) $entityId : null,
                'action' => $this->truncate($action, 60),
                'old_values' => $this->encodeJson($oldValues),
                'new_values' => $this->encodeJson($newValues),
                'ip_address' => $this->truncate($request->ipAddress(), 45),
                'user_agent' => $this->truncate($request->userAgent(), 255),
            ]);
        } catch (Throwable) {
            // Audit logging should never block the primary action.
        }
    }

    private function schemaIsReady(): bool
    {
        if ($this->schemaReady !== null) {
            return $this->schemaReady;
        }

        try {
            $statement = $this->db->query(
                "SELECT COUNT(*)
                 FROM information_schema.tables
                 WHERE table_schema = DATABASE()
                   AND table_name = 'audit_logs'"
            );
            $this->schemaReady = ((int) $statement->fetchColumn()) > 0;
        } catch (Throwable) {
            $this->schemaReady = false;
        }

        return $this->schemaReady;
    }

    private function encodeJson(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        if (is_string($value)) {
            return $value;
        }

        $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        return $encoded !== false ? $encoded : null;
    }

    private function truncate(?string $value, int $length): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        if ($trimmed === '') {
            return null;
        }

        return mb_substr($trimmed, 0, $length);
    }
}
