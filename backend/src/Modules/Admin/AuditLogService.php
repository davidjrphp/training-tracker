<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Modules\Auth\AuthService;
use App\Support\Database;
use PDO;
use Throwable;

final class AuditLogService
{
    public function __construct(
        private readonly PDO $db,
        private readonly AuthService $auth,
    ) {
    }

    public static function make(): self
    {
        return new self(Database::connection(), AuthService::make());
    }

    public function list(Request $request): void
    {
        $this->requireAdmin($request);

        $page = max(1, (int) $request->input('page', 1));
        $perPage = min(200, max(1, (int) $request->input('per_page', 10)));
        $offset = ($page - 1) * $perPage;
        $search = $request->string('search');
        $action = $request->string('action');
        $entityType = $request->string('entity_type');

        if (! $this->schemaReady()) {
            Response::json([
                'success' => true,
                'message' => 'Audit log storage is not ready in this environment.',
                'data' => [
                    'items' => [],
                    'schema_ready' => false,
                    'filters' => [
                        'actions' => [],
                        'entity_types' => [],
                    ],
                    'pagination' => [
                        'page' => $page,
                        'per_page' => $perPage,
                        'total' => 0,
                        'total_pages' => 1,
                    ],
                ],
            ]);

            return;
        }

        $bindings = [];
        $conditions = ['1 = 1'];

        if ($action !== '') {
            $conditions[] = 'al.action = :action';
            $bindings['action'] = $action;
        }

        if ($entityType !== '') {
            $conditions[] = 'al.entity_type = :entity_type';
            $bindings['entity_type'] = $entityType;
        }

        if ($search !== '') {
            $conditions[] = '(
                al.entity_type LIKE :search
                OR al.action LIKE :search
                OR CAST(al.entity_id AS CHAR) LIKE :search
                OR al.ip_address LIKE :search
                OR al.user_agent LIKE :search
                OR CONCAT(COALESCE(actor.first_name, \'\'), \' \', COALESCE(actor.last_name, \'\')) LIKE :search
                OR actor.username LIKE :search
                OR actor.email LIKE :search
                OR role.name LIKE :search
            )';
            $bindings['search'] = '%' . $search . '%';
        }

        $whereSql = 'WHERE ' . implode(' AND ', $conditions);
        $fromSql = ' FROM audit_logs al
            LEFT JOIN users actor ON actor.id = al.actor_user_id
            LEFT JOIN roles role ON role.id = actor.role_id ';

        $countStatement = $this->db->prepare('SELECT COUNT(*)' . $fromSql . $whereSql);
        $countStatement->execute($bindings);
        $total = (int) $countStatement->fetchColumn();

        $itemsStatement = $this->db->prepare(
            'SELECT
                al.id,
                al.actor_user_id,
                al.entity_type,
                al.entity_id,
                al.action,
                al.old_values,
                al.new_values,
                al.ip_address,
                al.user_agent,
                al.created_at,
                actor.first_name AS actor_first_name,
                actor.last_name AS actor_last_name,
                actor.username AS actor_username,
                actor.email AS actor_email,
                role.code AS actor_role_code,
                role.name AS actor_role_name
             ' . $fromSql . $whereSql . '
             ORDER BY al.created_at DESC, al.id DESC
             LIMIT ' . $perPage . ' OFFSET ' . $offset
        );
        $itemsStatement->execute($bindings);

        $actionOptions = $this->db->query(
            'SELECT DISTINCT action
             FROM audit_logs
             WHERE action IS NOT NULL AND action != \'\'
             ORDER BY action ASC'
        );
        $entityOptions = $this->db->query(
            'SELECT DISTINCT entity_type
             FROM audit_logs
             WHERE entity_type IS NOT NULL AND entity_type != \'\'
             ORDER BY entity_type ASC'
        );

        Response::json([
            'success' => true,
            'message' => 'Audit logs loaded successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $row): array => $this->transformRow($row),
                    $itemsStatement->fetchAll() ?: []
                ),
                'schema_ready' => true,
                'filters' => [
                    'actions' => array_map(
                        static fn (array $row): string => (string) $row['action'],
                        $actionOptions->fetchAll() ?: []
                    ),
                    'entity_types' => array_map(
                        static fn (array $row): string => (string) $row['entity_type'],
                        $entityOptions->fetchAll() ?: []
                    ),
                ],
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total' => $total,
                    'total_pages' => max(1, (int) ceil($total / $perPage)),
                ],
            ],
        ]);
    }

    private function transformRow(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'entity_type' => (string) $row['entity_type'],
            'entity_id' => $row['entity_id'] !== null ? (int) $row['entity_id'] : null,
            'action' => (string) $row['action'],
            'ip_address' => $row['ip_address'],
            'user_agent' => $row['user_agent'],
            'created_at' => $row['created_at'],
            'old_values' => $this->decodeJson($row['old_values'] ?? null),
            'new_values' => $this->decodeJson($row['new_values'] ?? null),
            'actor' => [
                'id' => $row['actor_user_id'] !== null ? (int) $row['actor_user_id'] : null,
                'full_name' => trim((string) (($row['actor_first_name'] ?? '') . ' ' . ($row['actor_last_name'] ?? ''))) ?: null,
                'username' => $row['actor_username'] ?? null,
                'email' => $row['actor_email'] ?? null,
                'role_code' => $row['actor_role_code'] ?? null,
                'role_name' => $row['actor_role_name'] ?? null,
            ],
        ];
    }

    private function decodeJson(?string $value): mixed
    {
        if ($value === null || $value === '') {
            return null;
        }

        $decoded = json_decode($value, true);

        return json_last_error() === JSON_ERROR_NONE ? $decoded : $value;
    }

    private function schemaReady(): bool
    {
        try {
            $statement = $this->db->query(
                "SELECT COUNT(*)
                 FROM information_schema.tables
                 WHERE table_schema = DATABASE()
                   AND table_name = 'audit_logs'"
            );

            return ((int) $statement->fetchColumn()) > 0;
        } catch (Throwable) {
            return false;
        }
    }

    private function requireAdmin(Request $request): array
    {
        $user = $this->auth->resolveAuthenticatedUser($request);

        if ($user === null) {
            throw new HttpException('Unauthenticated.', 401);
        }

        if (! in_array($user['role_code'] ?? null, ['admin', 'supervisor'], true)) {
            throw new HttpException('You are not authorized to access this resource.', 403);
        }

        return $user;
    }
}
