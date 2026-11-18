<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use PDO;

final class UserRepository
{
    private array $columnCache = [];
    private array $tableCache = [];

    public function __construct(
        private readonly PDO $db,
    ) {
    }

    public function findByIdentifier(string $identifier): ?array
    {
        $statement = $this->db->prepare(
            'SELECT u.*, r.code AS role_code, r.name AS role_name
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             WHERE (u.username = :identifier OR LOWER(u.email) = LOWER(:identifier))
               AND u.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['identifier' => $identifier]);

        $user = $statement->fetch();

        return is_array($user) ? $user : null;
    }

    public function findById(int $id): ?array
    {
        $technicalLaneSelect = $this->usersTableHasColumn('technical_lane_id')
            ? '
                u.technical_lane_id,
                tl.code AS technical_lane_code,
                tl.name AS technical_lane_name,'
            : '
                NULL AS technical_lane_id,
                NULL AS technical_lane_code,
                NULL AS technical_lane_name,';
        $technicalLaneJoin = $this->usersTableHasColumn('technical_lane_id')
            ? ' LEFT JOIN technical_lanes tl ON tl.id = u.technical_lane_id'
            : '';

        $statement = $this->db->prepare(
            'SELECT
                u.*,
                r.code AS role_code,
                r.name AS role_name,
                o.name AS organization_name,
                jt.title AS job_title_name,
                ' . $technicalLaneSelect . '
                p.name AS province_name,
                d.name AS district_name,
                f.name AS facility_name
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             LEFT JOIN organizations o ON o.id = u.organization_id
             LEFT JOIN job_titles jt ON jt.id = u.job_title_id
             ' . $technicalLaneJoin . '
             LEFT JOIN provinces p ON p.id = u.province_id
             LEFT JOIN districts d ON d.id = u.district_id
             LEFT JOIN facilities f ON f.id = u.facility_id
             WHERE u.id = :id
               AND u.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['id' => $id]);

        $user = $statement->fetch();

        return is_array($user) ? $user : null;
    }

    public function findByEmail(string $email): ?array
    {
        $statement = $this->db->prepare(
            'SELECT u.*, r.code AS role_code, r.name AS role_name
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             WHERE LOWER(u.email) = LOWER(:email)
               AND u.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['email' => $email]);

        $user = $statement->fetch();

        return is_array($user) ? $user : null;
    }

    public function findByUsername(string $username): ?array
    {
        $statement = $this->db->prepare(
            'SELECT u.*, r.code AS role_code, r.name AS role_name
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             WHERE u.username = :username
               AND u.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['username' => $username]);

        $user = $statement->fetch();

        return is_array($user) ? $user : null;
    }

    public function roleIdByCode(string $roleCode): ?int
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM roles
             WHERE code = :code
             LIMIT 1'
        );
        $statement->execute(['code' => $roleCode]);
        $row = $statement->fetch();

        return is_array($row) ? (int) $row['id'] : null;
    }

    public function createPendingTrainer(array $attributes): int
    {
        $payload = [
            'role_id' => $attributes['role_id'],
            'organization_id' => $attributes['organization_id'],
            'job_title_id' => $attributes['job_title_id'],
            'supervisor_user_id' => $attributes['supervisor_user_id'],
            'province_id' => $attributes['province_id'],
            'district_id' => $attributes['district_id'],
            'facility_id' => $attributes['facility_id'],
            'first_name' => $attributes['first_name'],
            'last_name' => $attributes['last_name'],
            'username' => $attributes['username'],
            'email' => $attributes['email'],
            'phone' => $attributes['phone'],
            'password_hash' => $attributes['password_hash'],
            'account_status' => 'pending',
        ];

        $columns = [
            'role_id',
            'organization_id',
            'job_title_id',
            'supervisor_user_id',
            'province_id',
            'district_id',
            'facility_id',
            'first_name',
            'last_name',
            'username',
            'email',
            'phone',
            'password_hash',
            'account_status',
        ];

        if ($this->usersTableHasColumn('trainer_type')) {
            $columns[] = 'trainer_type';
            $payload['trainer_type'] = $attributes['trainer_type'];
        }

        $placeholders = array_map(
            static fn (string $column): string => ':' . $column,
            $columns
        );

        $statement = $this->db->prepare(
            sprintf(
                'INSERT INTO users (%s) VALUES (%s)',
                implode(', ', $columns),
                implode(', ', $placeholders)
            )
        );

        $statement->execute($payload);

        return (int) $this->db->lastInsertId();
    }

    public function usersTableHasColumn(string $column): bool
    {
        if (array_key_exists($column, $this->columnCache)) {
            return $this->columnCache[$column];
        }

        $statement = $this->db->prepare(
            'SELECT COUNT(*) AS total
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = :table_name
               AND COLUMN_NAME = :column_name'
        );
        $statement->execute([
            'table_name' => 'users',
            'column_name' => $column,
        ]);

        $result = $statement->fetch();
        $exists = is_array($result) && (int) ($result['total'] ?? 0) > 0;
        $this->columnCache[$column] = $exists;

        return $exists;
    }

    public function tableExists(string $table): bool
    {
        if (array_key_exists($table, $this->tableCache)) {
            return $this->tableCache[$table];
        }

        $statement = $this->db->prepare(
            'SELECT COUNT(*) AS total
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = :table_name'
        );
        $statement->execute([
            'table_name' => $table,
        ]);

        $result = $statement->fetch();
        $exists = is_array($result) && (int) ($result['total'] ?? 0) > 0;
        $this->tableCache[$table] = $exists;

        return $exists;
    }

    public function listSupervisors(): array
    {
        $statement = $this->db->prepare(
            "SELECT
                u.id,
                CONCAT(u.first_name, ' ', u.last_name) AS label
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             WHERE u.deleted_at IS NULL
               AND u.account_status = 'active'
               AND r.code = 'supervisor'
             ORDER BY u.first_name ASC, u.last_name ASC"
        );
        $statement->execute();

        return $statement->fetchAll() ?: [];
    }

    public function listActiveUsersByRoles(array $roleCodes): array
    {
        $roleCodes = array_values(array_filter(array_unique(array_map(
            static fn (mixed $roleCode): string => trim((string) $roleCode),
            $roleCodes
        ))));

        if ($roleCodes === []) {
            return [];
        }

        $placeholders = [];
        $params = [];

        foreach ($roleCodes as $index => $roleCode) {
            $placeholder = ':role_' . $index;
            $placeholders[] = $placeholder;
            $params['role_' . $index] = $roleCode;
        }

        $statement = $this->db->prepare(
            'SELECT
                u.id,
                u.email,
                u.first_name,
                u.last_name,
                r.code AS role_code
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             WHERE u.deleted_at IS NULL
               AND u.account_status = \'active\'
               AND u.email IS NOT NULL
               AND TRIM(u.email) <> \'\'
               AND r.code IN (' . implode(', ', $placeholders) . ')
             ORDER BY u.first_name ASC, u.last_name ASC'
        );
        $statement->execute($params);

        return $statement->fetchAll() ?: [];
    }

    public function idExists(string $table, int $id): bool
    {
        $allowedTables = ['job_titles', 'organizations', 'provinces', 'districts', 'facilities', 'users', 'technical_lanes'];

        if (! in_array($table, $allowedTables, true)) {
            return false;
        }

        if (! $this->tableExists($table)) {
            return false;
        }

        $statement = $this->db->prepare("SELECT id FROM {$table} WHERE id = :id LIMIT 1");
        $statement->execute(['id' => $id]);

        return (bool) $statement->fetch();
    }

    public function districtBelongsToProvince(int $districtId, int $provinceId): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM districts
             WHERE id = :district_id
               AND province_id = :province_id
             LIMIT 1'
        );
        $statement->execute([
            'district_id' => $districtId,
            'province_id' => $provinceId,
        ]);

        return (bool) $statement->fetch();
    }

    public function facilityBelongsToDistrict(int $facilityId, int $districtId): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM facilities
             WHERE id = :facility_id
               AND district_id = :district_id
             LIMIT 1'
        );
        $statement->execute([
            'facility_id' => $facilityId,
            'district_id' => $districtId,
        ]);

        return (bool) $statement->fetch();
    }

    public function updatePassword(int $userId, string $passwordHash): void
    {
        $statement = $this->db->prepare(
            'UPDATE users
             SET password_hash = :password_hash,
                 password_changed_at = CURRENT_TIMESTAMP,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );

        $statement->execute([
            'id' => $userId,
            'password_hash' => $passwordHash,
        ]);
    }

    public function updateLastLogin(int $userId): void
    {
        $statement = $this->db->prepare(
            'UPDATE users
             SET last_login_at = CURRENT_TIMESTAMP,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );

        $statement->execute([
            'id' => $userId,
        ]);
    }

    public function findTrainerById(int $id): ?array
    {
        $trainerTypeSelect = $this->usersTableHasColumn('trainer_type')
            ? 'u.trainer_type AS trainer_type, '
            : 'NULL AS trainer_type, ';

        $statement = $this->db->prepare(
            'SELECT
                u.*,
                ' . $trainerTypeSelect . '
                r.code AS role_code,
                r.name AS role_name,
                o.name AS organization_name,
                jt.title AS job_title_name,
                p.name AS province_name,
                d.name AS district_name,
                f.name AS facility_name,
                CONCAT(su.first_name, " ", su.last_name) AS supervisor_name,
                su.email AS supervisor_email
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             LEFT JOIN organizations o ON o.id = u.organization_id
             LEFT JOIN job_titles jt ON jt.id = u.job_title_id
             LEFT JOIN provinces p ON p.id = u.province_id
             LEFT JOIN districts d ON d.id = u.district_id
             LEFT JOIN facilities f ON f.id = u.facility_id
             LEFT JOIN users su ON su.id = u.supervisor_user_id
             WHERE u.id = :id
               AND r.code = :role_code
               AND u.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute([
            'id' => $id,
            'role_code' => 'trainer',
        ]);

        $trainer = $statement->fetch();

        return is_array($trainer) ? $trainer : null;
    }

    public function paginatedTrainers(array $filters): array
    {
        $trainerTypeSelect = $this->usersTableHasColumn('trainer_type')
            ? 'u.trainer_type AS trainer_type, '
            : 'NULL AS trainer_type, ';
        $search = trim((string) ($filters['search'] ?? ''));
        $status = trim((string) ($filters['status'] ?? ''));
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 10)));
        $offset = ($page - 1) * $perPage;

        $where = [
            'u.deleted_at IS NULL',
            'r.code = :role_code',
        ];
        $params = [
            'role_code' => 'trainer',
        ];

        if ($search !== '') {
            $where[] = '(CONCAT(u.first_name, " ", u.last_name) LIKE :search
                OR u.username LIKE :search
                OR u.email LIKE :search
                OR u.phone LIKE :search
                OR p.name LIKE :search
                OR d.name LIKE :search
                OR f.name LIKE :search
                OR CONCAT(su.first_name, " ", su.last_name) LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        if ($status !== '' && in_array($status, ['pending', 'active', 'suspended', 'disabled'], true)) {
            $where[] = 'u.account_status = :account_status';
            $params['account_status'] = $status;
        }

        $whereSql = implode(' AND ', $where);

        $countStatement = $this->db->prepare(
            'SELECT COUNT(*) AS total
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             LEFT JOIN provinces p ON p.id = u.province_id
             LEFT JOIN districts d ON d.id = u.district_id
             LEFT JOIN facilities f ON f.id = u.facility_id
             LEFT JOIN users su ON su.id = u.supervisor_user_id
             WHERE ' . $whereSql
        );
        $countStatement->execute($params);
        $countRow = $countStatement->fetch();
        $total = is_array($countRow) ? (int) ($countRow['total'] ?? 0) : 0;

        $itemsStatement = $this->db->prepare(
            'SELECT
                u.id,
                u.organization_id,
                u.job_title_id,
                u.supervisor_user_id,
                u.province_id,
                u.district_id,
                u.facility_id,
                u.first_name,
                u.last_name,
                u.username,
                u.email,
                u.phone,
                u.account_status,
                u.created_at,
                u.updated_at,
                ' . $trainerTypeSelect . '
                o.name AS organization_name,
                jt.title AS job_title_name,
                p.name AS province_name,
                d.name AS district_name,
                f.name AS facility_name,
                CONCAT(su.first_name, " ", su.last_name) AS supervisor_name
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             LEFT JOIN organizations o ON o.id = u.organization_id
             LEFT JOIN job_titles jt ON jt.id = u.job_title_id
             LEFT JOIN provinces p ON p.id = u.province_id
             LEFT JOIN districts d ON d.id = u.district_id
             LEFT JOIN facilities f ON f.id = u.facility_id
             LEFT JOIN users su ON su.id = u.supervisor_user_id
             WHERE ' . $whereSql . '
             ORDER BY u.id DESC
             LIMIT :limit OFFSET :offset'
        );

        foreach ($params as $key => $value) {
            $itemsStatement->bindValue(':' . $key, $value);
        }

        $itemsStatement->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $itemsStatement->bindValue(':offset', $offset, PDO::PARAM_INT);
        $itemsStatement->execute();

        return [
            'items' => $itemsStatement->fetchAll() ?: [],
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => $perPage > 0 ? (int) ceil($total / $perPage) : 1,
            ],
        ];
    }

    public function paginatedUsersByRole(string $roleCode, array $filters): array
    {
        $technicalLaneSelect = $this->usersTableHasColumn('technical_lane_id')
            ? '
                u.technical_lane_id,
                tl.code AS technical_lane_code,
                tl.name AS technical_lane_name,'
            : '
                NULL AS technical_lane_id,
                NULL AS technical_lane_code,
                NULL AS technical_lane_name,';
        $technicalLaneJoin = $this->usersTableHasColumn('technical_lane_id')
            ? ' LEFT JOIN technical_lanes tl ON tl.id = u.technical_lane_id'
            : '';
        $search = trim((string) ($filters['search'] ?? ''));
        $status = trim((string) ($filters['status'] ?? ''));
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 10)));
        $offset = ($page - 1) * $perPage;

        $where = [
            'u.deleted_at IS NULL',
            'r.code = :role_code',
        ];
        $params = [
            'role_code' => $roleCode,
        ];

        if ($search !== '') {
            $where[] = '(CONCAT(u.first_name, " ", u.last_name) LIKE :search
                OR u.username LIKE :search
                OR u.email LIKE :search
                OR u.phone LIKE :search
                OR o.name LIKE :search
                OR jt.title LIKE :search
                OR p.name LIKE :search
                OR d.name LIKE :search
                OR f.name LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        if ($status !== '' && in_array($status, ['pending', 'active', 'suspended', 'disabled'], true)) {
            $where[] = 'u.account_status = :account_status';
            $params['account_status'] = $status;
        }

        $whereSql = implode(' AND ', $where);

        $countStatement = $this->db->prepare(
            'SELECT COUNT(*) AS total
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             LEFT JOIN organizations o ON o.id = u.organization_id
             LEFT JOIN job_titles jt ON jt.id = u.job_title_id
             ' . $technicalLaneJoin . '
             LEFT JOIN provinces p ON p.id = u.province_id
             LEFT JOIN districts d ON d.id = u.district_id
             LEFT JOIN facilities f ON f.id = u.facility_id
             WHERE ' . $whereSql
        );
        $countStatement->execute($params);
        $countRow = $countStatement->fetch();
        $total = is_array($countRow) ? (int) ($countRow['total'] ?? 0) : 0;

        $itemsStatement = $this->db->prepare(
            'SELECT
                u.id,
                u.organization_id,
                u.job_title_id,
                u.province_id,
                u.district_id,
                u.facility_id,
                u.first_name,
                u.last_name,
                u.username,
                u.email,
                u.phone,
                u.account_status,
                u.created_at,
                u.updated_at,
                ' . $technicalLaneSelect . '
                o.name AS organization_name,
                jt.title AS job_title_name,
                p.name AS province_name,
                d.name AS district_name,
                f.name AS facility_name
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             LEFT JOIN organizations o ON o.id = u.organization_id
             LEFT JOIN job_titles jt ON jt.id = u.job_title_id
             ' . $technicalLaneJoin . '
             LEFT JOIN provinces p ON p.id = u.province_id
             LEFT JOIN districts d ON d.id = u.district_id
             LEFT JOIN facilities f ON f.id = u.facility_id
             WHERE ' . $whereSql . '
             ORDER BY u.id DESC
             LIMIT :limit OFFSET :offset'
        );

        foreach ($params as $key => $value) {
            $itemsStatement->bindValue(':' . $key, $value);
        }

        $itemsStatement->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $itemsStatement->bindValue(':offset', $offset, PDO::PARAM_INT);
        $itemsStatement->execute();

        return [
            'items' => $itemsStatement->fetchAll() ?: [],
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => $perPage > 0 ? (int) ceil($total / $perPage) : 1,
            ],
        ];
    }

    public function findManagedUserByRoleAndId(string $roleCode, int $id): ?array
    {
        $technicalLaneSelect = $this->usersTableHasColumn('technical_lane_id')
            ? '
                u.technical_lane_id,
                tl.code AS technical_lane_code,
                tl.name AS technical_lane_name,'
            : '
                NULL AS technical_lane_id,
                NULL AS technical_lane_code,
                NULL AS technical_lane_name,';
        $technicalLaneJoin = $this->usersTableHasColumn('technical_lane_id')
            ? ' LEFT JOIN technical_lanes tl ON tl.id = u.technical_lane_id'
            : '';
        $statement = $this->db->prepare(
            'SELECT
                u.id,
                u.organization_id,
                u.job_title_id,
                ' . $technicalLaneSelect . '
                u.province_id,
                u.district_id,
                u.facility_id,
                u.first_name,
                u.last_name,
                u.username,
                u.email,
                u.phone,
                u.account_status,
                u.created_at,
                u.updated_at,
                o.name AS organization_name,
                jt.title AS job_title_name,
                p.name AS province_name,
                d.name AS district_name,
                f.name AS facility_name
             FROM users u
             INNER JOIN roles r ON r.id = u.role_id
             LEFT JOIN organizations o ON o.id = u.organization_id
             LEFT JOIN job_titles jt ON jt.id = u.job_title_id
             ' . $technicalLaneJoin . '
             LEFT JOIN provinces p ON p.id = u.province_id
             LEFT JOIN districts d ON d.id = u.district_id
             LEFT JOIN facilities f ON f.id = u.facility_id
             WHERE u.id = :id
               AND r.code = :role_code
               AND u.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute([
            'id' => $id,
            'role_code' => $roleCode,
        ]);

        $user = $statement->fetch();

        return is_array($user) ? $user : null;
    }

    public function updateTrainerStatus(int $id, string $status): void
    {
        $statement = $this->db->prepare(
            'UPDATE users u
             INNER JOIN roles r ON r.id = u.role_id
             SET u.account_status = :account_status,
                 u.updated_at = CURRENT_TIMESTAMP
             WHERE u.id = :id
               AND r.code = :role_code
               AND u.deleted_at IS NULL'
        );
        $statement->execute([
            'id' => $id,
            'role_code' => 'trainer',
            'account_status' => $status,
        ]);
    }

    public function updateTrainer(array $attributes): void
    {
        $columns = [
            'organization_id',
            'job_title_id',
            'supervisor_user_id',
            'province_id',
            'district_id',
            'facility_id',
            'first_name',
            'last_name',
            'username',
            'email',
            'phone',
        ];

        if ($this->usersTableHasColumn('trainer_type')) {
            $columns[] = 'trainer_type';
        }

        $assignments = array_map(
            static fn (string $column): string => sprintf('u.%s = :%s', $column, $column),
            $columns
        );
        $assignments[] = 'u.updated_at = CURRENT_TIMESTAMP';

        $payload = [
            'id' => $attributes['id'],
            'organization_id' => $attributes['organization_id'],
            'job_title_id' => $attributes['job_title_id'],
            'supervisor_user_id' => $attributes['supervisor_user_id'],
            'province_id' => $attributes['province_id'],
            'district_id' => $attributes['district_id'],
            'facility_id' => $attributes['facility_id'],
            'first_name' => $attributes['first_name'],
            'last_name' => $attributes['last_name'],
            'username' => $attributes['username'],
            'email' => $attributes['email'],
            'phone' => $attributes['phone'],
        ];

        if (in_array('trainer_type', $columns, true)) {
            $payload['trainer_type'] = $attributes['trainer_type'];
        }

        $statement = $this->db->prepare(
            'UPDATE users u
             INNER JOIN roles r ON r.id = u.role_id
             SET ' . implode(', ', $assignments) . '
             WHERE u.id = :id
               AND r.code = :role_code
               AND u.deleted_at IS NULL'
        );
        $payload['role_code'] = 'trainer';
        $statement->execute($payload);
    }

    public function createManagedUser(array $attributes): int
    {
        $columns = [
            'role_id',
            'organization_id',
            'job_title_id',
            'province_id',
            'district_id',
            'facility_id',
            'first_name',
            'last_name',
            'username',
            'email',
            'phone',
            'password_hash',
            'account_status',
        ];

        if ($this->usersTableHasColumn('technical_lane_id')) {
            $columns[] = 'technical_lane_id';
        }

        $statement = $this->db->prepare(
            sprintf(
                'INSERT INTO users (%s) VALUES (%s)',
                implode(', ', $columns),
                implode(', ', array_map(static fn (string $column): string => ':' . $column, $columns))
            )
        );

        $payload = [
            'role_id' => $attributes['role_id'],
            'organization_id' => $attributes['organization_id'],
            'job_title_id' => $attributes['job_title_id'],
            'province_id' => $attributes['province_id'],
            'district_id' => $attributes['district_id'],
            'facility_id' => $attributes['facility_id'],
            'first_name' => $attributes['first_name'],
            'last_name' => $attributes['last_name'],
            'username' => $attributes['username'],
            'email' => $attributes['email'],
            'phone' => $attributes['phone'],
            'password_hash' => $attributes['password_hash'],
            'account_status' => $attributes['account_status'] ?? 'active',
        ];

        if (in_array('technical_lane_id', $columns, true)) {
            $payload['technical_lane_id'] = $attributes['technical_lane_id'] ?? null;
        }

        $statement->execute($payload);

        return (int) $this->db->lastInsertId();
    }

    public function updateManagedUser(string $roleCode, array $attributes): void
    {
        $assignments = [
            'u.organization_id = :organization_id',
            'u.job_title_id = :job_title_id',
            'u.province_id = :province_id',
            'u.district_id = :district_id',
            'u.facility_id = :facility_id',
            'u.first_name = :first_name',
            'u.last_name = :last_name',
            'u.username = :username',
            'u.email = :email',
            'u.phone = :phone',
            'u.updated_at = CURRENT_TIMESTAMP',
        ];

        if ($this->usersTableHasColumn('technical_lane_id')) {
            $assignments[] = 'u.technical_lane_id = :technical_lane_id';
        }

        $statement = $this->db->prepare(
            'UPDATE users u
             INNER JOIN roles r ON r.id = u.role_id
             SET ' . implode(', ', $assignments) . '
             WHERE u.id = :id
               AND r.code = :role_code
               AND u.deleted_at IS NULL'
        );

        $payload = [
            'id' => $attributes['id'],
            'organization_id' => $attributes['organization_id'],
            'job_title_id' => $attributes['job_title_id'],
            'province_id' => $attributes['province_id'],
            'district_id' => $attributes['district_id'],
            'facility_id' => $attributes['facility_id'],
            'first_name' => $attributes['first_name'],
            'last_name' => $attributes['last_name'],
            'username' => $attributes['username'],
            'email' => $attributes['email'],
            'phone' => $attributes['phone'],
            'role_code' => $roleCode,
        ];

        if ($this->usersTableHasColumn('technical_lane_id')) {
            $payload['technical_lane_id'] = $attributes['technical_lane_id'] ?? null;
        }

        $statement->execute($payload);
    }

    public function updateOwnProfile(int $id, array $attributes): void
    {
        $assignments = [
            'organization_id = :organization_id',
            'job_title_id = :job_title_id',
            'province_id = :province_id',
            'district_id = :district_id',
            'facility_id = :facility_id',
            'first_name = :first_name',
            'last_name = :last_name',
            'username = :username',
            'email = :email',
            'phone = :phone',
            'updated_at = CURRENT_TIMESTAMP',
        ];

        if ($this->usersTableHasColumn('technical_lane_id')) {
            $assignments[] = 'technical_lane_id = :technical_lane_id';
        }

        $statement = $this->db->prepare(
            'UPDATE users
             SET ' . implode(', ', $assignments) . '
             WHERE id = :id
               AND deleted_at IS NULL'
        );

        $payload = [
            'id' => $id,
            'organization_id' => $attributes['organization_id'],
            'job_title_id' => $attributes['job_title_id'],
            'province_id' => $attributes['province_id'],
            'district_id' => $attributes['district_id'],
            'facility_id' => $attributes['facility_id'],
            'first_name' => $attributes['first_name'],
            'last_name' => $attributes['last_name'],
            'username' => $attributes['username'],
            'email' => $attributes['email'],
            'phone' => $attributes['phone'],
        ];

        if ($this->usersTableHasColumn('technical_lane_id')) {
            $payload['technical_lane_id'] = $attributes['technical_lane_id'] ?? null;
        }

        $statement->execute($payload);
    }

    public function softDeleteManagedUser(string $roleCode, int $id): void
    {
        $statement = $this->db->prepare(
            'UPDATE users u
             INNER JOIN roles r ON r.id = u.role_id
             SET u.deleted_at = CURRENT_TIMESTAMP,
                 u.updated_at = CURRENT_TIMESTAMP
             WHERE u.id = :id
               AND r.code = :role_code
               AND u.deleted_at IS NULL'
        );

        $statement->execute([
            'id' => $id,
            'role_code' => $roleCode,
        ]);
    }
}
