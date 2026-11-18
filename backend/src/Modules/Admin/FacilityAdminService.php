<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Modules\Auth\AuthService;
use App\Support\AuditLogger;
use App\Support\Database;
use PDO;
use Throwable;

final class FacilityAdminService
{
    public function __construct(
        private readonly PDO $db,
        private readonly AuthService $auth,
        private readonly AuditLogger $audit,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, AuthService::make(), new AuditLogger($db));
    }

    public function list(Request $request): void
    {
        $this->requireAdmin($request);

        $page = max(1, (int) $request->input('page', 1));
        $perPage = max(1, min(100, (int) $request->input('per_page', 10)));
        $offset = ($page - 1) * $perPage;
        $search = $request->string('search');
        $provinceId = (int) $request->input('province_id', 0);
        $districtId = (int) $request->input('district_id', 0);
        $status = $request->string('status');

        $bindings = [];
        $conditions = ['fac.deleted_at IS NULL'];

        if ($search !== '') {
            $conditions[] = '(fac.name LIKE :search OR fac.mfl_code LIKE :search OR fac.facility_type LIKE :search OR dist.name LIKE :search OR prov.name LIKE :search)';
            $bindings['search'] = '%' . $search . '%';
        }

        if ($provinceId > 0) {
            $conditions[] = 'prov.id = :province_id';
            $bindings['province_id'] = $provinceId;
        }

        if ($districtId > 0) {
            $conditions[] = 'dist.id = :district_id';
            $bindings['district_id'] = $districtId;
        }

        if ($status === 'active') {
            $conditions[] = 'fac.is_active = 1';
        } elseif ($status === 'inactive') {
            $conditions[] = 'fac.is_active = 0';
        }

        $whereSql = 'WHERE ' . implode(' AND ', $conditions);

        $countStatement = $this->db->prepare(
            'SELECT COUNT(*)
             FROM facilities fac
             INNER JOIN districts dist ON dist.id = fac.district_id
             INNER JOIN provinces prov ON prov.id = dist.province_id
             ' . $whereSql
        );
        $countStatement->execute($bindings);
        $total = (int) $countStatement->fetchColumn();

        $itemsStatement = $this->db->prepare(
            'SELECT
                fac.id,
                fac.name,
                fac.mfl_code,
                fac.facility_type,
                fac.is_active,
                fac.created_at,
                fac.updated_at,
                dist.id AS district_id,
                dist.name AS district_name,
                prov.id AS province_id,
                prov.name AS province_name
             FROM facilities fac
             INNER JOIN districts dist ON dist.id = fac.district_id
             INNER JOIN provinces prov ON prov.id = dist.province_id
             ' . $whereSql . '
             ORDER BY prov.name ASC, dist.name ASC, fac.name ASC
             LIMIT ' . $perPage . ' OFFSET ' . $offset
        );
        $itemsStatement->execute($bindings);

        Response::json([
            'success' => true,
            'message' => 'Facilities loaded successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $facility): array => $this->transformFacility($facility),
                    $itemsStatement->fetchAll() ?: []
                ),
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total' => $total,
                    'total_pages' => max(1, (int) ceil($total / $perPage)),
                ],
            ],
        ]);
    }

    public function create(Request $request): void
    {
        $user = $this->requireAdmin($request);

        $payload = $this->extractPayload($request);
        $errors = $this->validatePayload($payload);

        if ($this->facilityNameExists($payload['district_id'], $payload['name'])) {
            $errors['name'] = 'A facility with this name already exists in the selected district.';
        }

        if ($payload['mfl_code'] !== '' && $this->mflCodeExists($payload['mfl_code'])) {
            $errors['mfl_code'] = 'That MFL code is already assigned to another facility.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        try {
            $this->db->beginTransaction();

            $statement = $this->db->prepare(
                'INSERT INTO facilities (
                    district_id,
                    name,
                    mfl_code,
                    facility_type,
                    is_active
                ) VALUES (
                    :district_id,
                    :name,
                    :mfl_code,
                    :facility_type,
                    :is_active
                )'
            );

            $statement->execute([
                'district_id' => $payload['district_id'],
                'name' => $payload['name'],
                'mfl_code' => $payload['mfl_code'] !== '' ? $payload['mfl_code'] : null,
                'facility_type' => $payload['facility_type'] !== '' ? $payload['facility_type'] : null,
                'is_active' => $payload['is_active'],
            ]);

            $facilityId = (int) $this->db->lastInsertId();
            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to create the facility at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $facility = $this->findFacilityById($facilityId);

        $this->audit->log(
            $request,
            (int) $user['id'],
            'facility',
            $facilityId,
            'create',
            null,
            $facility
        );

        Response::json([
            'success' => true,
            'message' => 'Facility created successfully.',
            'data' => [
                'facility' => $facility,
            ],
        ], 201);
    }

    public function update(Request $request): void
    {
        $user = $this->requireAdmin($request);

        $facilityId = (int) $request->input('facility_id', 0);
        if ($facilityId < 1) {
            throw new ValidationException('A valid facility is required.', [
                'facility_id' => 'Select a valid facility.',
            ]);
        }

        $existing = $this->findFacilityRecord($facilityId);
        if ($existing === null) {
            throw new HttpException('Facility not found.', 404);
        }

        $before = $this->findFacilityById($facilityId);

        $payload = $this->extractPayload($request);
        $errors = $this->validatePayload($payload, $facilityId);

        if ($this->facilityNameExists($payload['district_id'], $payload['name'], $facilityId)) {
            $errors['name'] = 'A facility with this name already exists in the selected district.';
        }

        if ($payload['mfl_code'] !== '' && $this->mflCodeExists($payload['mfl_code'], $facilityId)) {
            $errors['mfl_code'] = 'That MFL code is already assigned to another facility.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        try {
            $this->db->beginTransaction();

            $statement = $this->db->prepare(
                'UPDATE facilities
                 SET
                    district_id = :district_id,
                    name = :name,
                    mfl_code = :mfl_code,
                    facility_type = :facility_type,
                    is_active = :is_active,
                    updated_at = CURRENT_TIMESTAMP
                 WHERE id = :id
                 LIMIT 1'
            );

            $statement->execute([
                'id' => $facilityId,
                'district_id' => $payload['district_id'],
                'name' => $payload['name'],
                'mfl_code' => $payload['mfl_code'] !== '' ? $payload['mfl_code'] : null,
                'facility_type' => $payload['facility_type'] !== '' ? $payload['facility_type'] : null,
                'is_active' => $payload['is_active'],
            ]);

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to update the facility at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $facility = $this->findFacilityById($facilityId);

        $this->audit->log(
            $request,
            (int) $user['id'],
            'facility',
            $facilityId,
            'update',
            $before,
            $facility
        );

        Response::json([
            'success' => true,
            'message' => 'Facility updated successfully.',
            'data' => [
                'facility' => $facility,
            ],
        ]);
    }

    private function extractPayload(Request $request): array
    {
        return [
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'name' => $request->string('name'),
            'mfl_code' => $request->string('mfl_code'),
            'facility_type' => $request->string('facility_type'),
            'is_active' => $request->boolean('is_active', true) ? 1 : 0,
        ];
    }

    private function validatePayload(array $payload, ?int $facilityId = null): array
    {
        $errors = [];

        if ($facilityId !== null && $facilityId < 1) {
            $errors['facility_id'] = 'Select a valid facility.';
        }

        if ($payload['province_id'] < 1 || ! $this->recordExists('provinces', $payload['province_id'])) {
            $errors['province_id'] = 'Select a valid province.';
        }

        if ($payload['district_id'] < 1 || ! $this->recordExists('districts', $payload['district_id'])) {
            $errors['district_id'] = 'Select a valid district.';
        } elseif (! $this->districtBelongsToProvince($payload['district_id'], $payload['province_id'])) {
            $errors['district_id'] = 'The selected district does not belong to the selected province.';
        }

        if ($payload['name'] === '') {
            $errors['name'] = 'Facility name is required.';
        }

        if ($payload['mfl_code'] !== '' && mb_strlen($payload['mfl_code']) > 32) {
            $errors['mfl_code'] = 'MFL code must be 32 characters or fewer.';
        }

        if ($payload['facility_type'] !== '' && mb_strlen($payload['facility_type']) > 80) {
            $errors['facility_type'] = 'Facility type must be 80 characters or fewer.';
        }

        return $errors;
    }

    private function recordExists(string $table, int $id): bool
    {
        $statement = $this->db->prepare("SELECT id FROM {$table} WHERE id = :id LIMIT 1");
        $statement->execute(['id' => $id]);

        return $statement->fetchColumn() !== false;
    }

    private function districtBelongsToProvince(int $districtId, int $provinceId): bool
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM districts
             WHERE id = :district_id AND province_id = :province_id
             LIMIT 1'
        );
        $statement->execute([
            'district_id' => $districtId,
            'province_id' => $provinceId,
        ]);

        return $statement->fetchColumn() !== false;
    }

    private function facilityNameExists(int $districtId, string $name, ?int $exceptId = null): bool
    {
        $sql = 'SELECT id
                FROM facilities
                WHERE deleted_at IS NULL
                  AND district_id = :district_id
                  AND LOWER(name) = LOWER(:name)';

        if ($exceptId !== null) {
            $sql .= ' AND id != :except_id';
        }

        $sql .= ' LIMIT 1';

        $statement = $this->db->prepare($sql);
        $statement->bindValue('district_id', $districtId, PDO::PARAM_INT);
        $statement->bindValue('name', $name, PDO::PARAM_STR);

        if ($exceptId !== null) {
            $statement->bindValue('except_id', $exceptId, PDO::PARAM_INT);
        }

        $statement->execute();

        return $statement->fetchColumn() !== false;
    }

    private function mflCodeExists(string $mflCode, ?int $exceptId = null): bool
    {
        $sql = 'SELECT id
                FROM facilities
                WHERE deleted_at IS NULL
                  AND mfl_code = :mfl_code';

        if ($exceptId !== null) {
            $sql .= ' AND id != :except_id';
        }

        $sql .= ' LIMIT 1';

        $statement = $this->db->prepare($sql);
        $statement->bindValue('mfl_code', $mflCode, PDO::PARAM_STR);

        if ($exceptId !== null) {
            $statement->bindValue('except_id', $exceptId, PDO::PARAM_INT);
        }

        $statement->execute();

        return $statement->fetchColumn() !== false;
    }

    private function findFacilityRecord(int $facilityId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT id
             FROM facilities
             WHERE id = :id AND deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['id' => $facilityId]);
        $record = $statement->fetch();

        return is_array($record) ? $record : null;
    }

    private function findFacilityById(int $facilityId): ?array
    {
        $statement = $this->db->prepare(
            'SELECT
                fac.id,
                fac.name,
                fac.mfl_code,
                fac.facility_type,
                fac.is_active,
                fac.created_at,
                fac.updated_at,
                dist.id AS district_id,
                dist.name AS district_name,
                prov.id AS province_id,
                prov.name AS province_name
             FROM facilities fac
             INNER JOIN districts dist ON dist.id = fac.district_id
             INNER JOIN provinces prov ON prov.id = dist.province_id
             WHERE fac.id = :id
               AND fac.deleted_at IS NULL
             LIMIT 1'
        );
        $statement->execute(['id' => $facilityId]);
        $facility = $statement->fetch();

        return is_array($facility) ? $this->transformFacility($facility) : null;
    }

    private function transformFacility(array $facility): array
    {
        return [
            'id' => (int) $facility['id'],
            'name' => $facility['name'],
            'mfl_code' => $facility['mfl_code'],
            'facility_type' => $facility['facility_type'],
            'is_active' => (bool) $facility['is_active'],
            'created_at' => $facility['created_at'],
            'updated_at' => $facility['updated_at'],
            'district' => [
                'id' => (int) $facility['district_id'],
                'name' => $facility['district_name'],
            ],
            'province' => [
                'id' => (int) $facility['province_id'],
                'name' => $facility['province_name'],
            ],
        ];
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
