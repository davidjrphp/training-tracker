<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Support\Access;
use App\Support\AuditLogger;
use App\Support\Database;
use App\Support\IntegrationEvents;
use PDO;

/**
 * Shared plumbing for the Healthy Learners training services.
 */
abstract class BaseService
{
    public function __construct(
        protected readonly PDO $db,
        protected readonly Access $access,
        protected readonly AuditLogger $audit,
        protected readonly IntegrationEvents $events,
    ) {
    }

    public static function make(): static
    {
        $db = Database::connection();

        return new static($db, Access::make(), new AuditLogger($db), new IntegrationEvents($db));
    }

    protected function engine(): CompletionEngine
    {
        return new CompletionEngine($this->db);
    }

    protected function ok(mixed $data = null, string $message = 'OK', int $status = 200): void
    {
        $payload = ['success' => true, 'message' => $message];

        if ($data !== null) {
            $payload['data'] = $data;
        }

        Response::json($payload, $status);
    }

    /**
     * @param array<string, string> $errors
     */
    protected function failIfErrors(array $errors, string $message = 'Please correct the highlighted fields.'): void
    {
        if ($errors !== []) {
            throw new ValidationException($message, $errors);
        }
    }

    protected function notFound(string $what = 'Record'): never
    {
        throw new HttpException($what . ' not found.', 404);
    }

    protected function fetchOne(string $sql, array $params = []): ?array
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);
        $row = $statement->fetch();

        return $row ?: null;
    }

    protected function fetchAll(string $sql, array $params = []): array
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);

        return $statement->fetchAll() ?: [];
    }

    protected function fetchValue(string $sql, array $params = []): mixed
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);
        $value = $statement->fetchColumn();

        return $value === false ? null : $value;
    }

    protected function execute(string $sql, array $params = []): int
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);

        return $statement->rowCount();
    }

    protected function intInput(Request $request, string $key): int
    {
        $value = $request->input($key, 0);

        return is_numeric($value) ? (int) $value : 0;
    }

    protected function nullableInt(mixed $value): ?int
    {
        return is_numeric($value) && (int) $value > 0 ? (int) $value : null;
    }

    protected function boolValue(mixed $value, bool $default = false): bool
    {
        if (is_bool($value)) {
            return $value;
        }

        if (is_int($value)) {
            return $value === 1;
        }

        if (is_string($value) && $value !== '') {
            return in_array(strtolower($value), ['1', 'true', 'yes', 'on'], true);
        }

        return $default;
    }

    protected function isValidDate(string $value): bool
    {
        $date = \DateTimeImmutable::createFromFormat('Y-m-d', $value);

        return $date !== false && $date->format('Y-m-d') === $value;
    }

    /**
     * Cohorts a user may see: managers see everything, trainers only assigned cohorts.
     *
     * @return array{0: string, 1: array<string, mixed>} SQL fragment + params, applied to alias "te"
     */
    protected function cohortScope(array $user, string $alias = 'te'): array
    {
        if (Access::isManager($user)) {
            return ['1 = 1', []];
        }

        return [
            "EXISTS (SELECT 1 FROM training_event_trainers scope_tet
                     WHERE scope_tet.training_event_id = {$alias}.id AND scope_tet.user_id = :scope_user_id)",
            ['scope_user_id' => (int) $user['id']],
        ];
    }

    protected function requireCohortAccess(array $user, int $cohortId): array
    {
        [$scopeSql, $scopeParams] = $this->cohortScope($user);
        $cohort = $this->fetchOne(
            "SELECT te.*, tp.name AS program_name, tp.code AS program_code
             FROM training_events te
             INNER JOIN training_programs tp ON tp.id = te.program_id
             WHERE te.id = :id AND te.deleted_at IS NULL AND te.cohort_code IS NOT NULL AND {$scopeSql}",
            ['id' => $cohortId] + $scopeParams
        );

        if ($cohort === null) {
            $this->notFound('Cohort');
        }

        return $cohort;
    }

    protected function pagination(Request $request, int $default = 20, int $max = 200): array
    {
        $page = max(1, $this->intInput($request, 'page'));
        $perPage = $this->intInput($request, 'per_page');
        $perPage = $perPage > 0 ? min($max, $perPage) : $default;

        return [$page, $perPage, ($page - 1) * $perPage];
    }

    protected function paginate(string $countSql, string $itemsSql, array $params, int $page, int $perPage): array
    {
        $total = (int) $this->fetchValue($countSql, $params);
        $statement = $this->db->prepare($itemsSql . ' LIMIT :limit OFFSET :offset');

        foreach ($params as $key => $value) {
            $statement->bindValue(':' . $key, $value);
        }

        $statement->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $statement->bindValue(':offset', ($page - 1) * $perPage, PDO::PARAM_INT);
        $statement->execute();

        return [
            'items' => $statement->fetchAll() ?: [],
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => max(1, (int) ceil($total / max(1, $perPage))),
            ],
        ];
    }

    protected static function fullName(array $row, string $first = 'first_name', string $last = 'last_name'): string
    {
        return trim(($row[$first] ?? '') . ' ' . ($row[$last] ?? ''));
    }
}
