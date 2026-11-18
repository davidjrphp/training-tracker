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

final class SystemSettingsService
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

    public function systemLookups(Request $request): void
    {
        $this->requireAdmin($request);

        $phaseStatement = $this->db->query(
            'SELECT id, code, name, description, is_active, created_at, updated_at
             FROM deployment_phases
             ORDER BY name ASC'
        );

        $targetStatement = $this->db->query(
            'SELECT
                pt.id,
                pt.target,
                pt.start_date,
                pt.end_date,
                pt.created_at,
                prov.id AS province_id,
                prov.name AS province_name,
                dp.id AS deployment_phase_id,
                dp.name AS phase_name
             FROM provincial_targets pt
             INNER JOIN provinces prov ON prov.id = pt.province_id
             INNER JOIN deployment_phases dp ON dp.id = pt.deployment_phase_id
             ORDER BY pt.created_at DESC
             LIMIT 8'
        );

        Response::json([
            'success' => true,
            'message' => 'System settings lookups loaded successfully.',
            'data' => [
                'deployment_phases' => array_map(
                    static fn (array $row): array => [
                        'id' => (int) $row['id'],
                        'code' => $row['code'],
                        'name' => $row['name'],
                        'description' => $row['description'],
                        'is_active' => (bool) $row['is_active'],
                        'created_at' => $row['created_at'],
                        'updated_at' => $row['updated_at'],
                    ],
                    $phaseStatement->fetchAll() ?: []
                ),
                'recent_targets' => array_map(
                    static fn (array $row): array => [
                        'id' => (int) $row['id'],
                        'target' => (int) $row['target'],
                        'start_date' => $row['start_date'],
                        'end_date' => $row['end_date'],
                        'created_at' => $row['created_at'],
                        'province' => [
                            'id' => (int) $row['province_id'],
                            'name' => $row['province_name'],
                        ],
                        'deployment_phase' => [
                            'id' => (int) $row['deployment_phase_id'],
                            'name' => $row['phase_name'],
                        ],
                    ],
                    $targetStatement->fetchAll() ?: []
                ),
            ],
        ]);
    }

    public function createDeploymentPhase(Request $request): void
    {
        $user = $this->requireAdmin($request);

        $payload = [
            'code' => strtolower($request->string('code')),
            'name' => $request->string('name'),
            'description' => $request->string('description'),
            'is_active' => $request->boolean('is_active', true) ? 1 : 0,
        ];

        $errors = [];

        if ($payload['code'] === '') {
            $errors['code'] = 'Phase code is required.';
        } elseif (mb_strlen($payload['code']) > 50) {
            $errors['code'] = 'Phase code must be 50 characters or fewer.';
        }

        if ($payload['name'] === '') {
            $errors['name'] = 'Phase name is required.';
        } elseif (mb_strlen($payload['name']) > 120) {
            $errors['name'] = 'Phase name must be 120 characters or fewer.';
        }

        if ($payload['description'] !== '' && mb_strlen($payload['description']) > 255) {
            $errors['description'] = 'Description must be 255 characters or fewer.';
        }

        $existingPhase = $this->db->prepare(
            'SELECT id FROM deployment_phases WHERE LOWER(code) = LOWER(:code) LIMIT 1'
        );
        $existingPhase->execute(['code' => $payload['code']]);

        if ($existingPhase->fetchColumn() !== false) {
            $errors['code'] = 'That phase code already exists.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        try {
            $statement = $this->db->prepare(
                'INSERT INTO deployment_phases (code, name, description, is_active)
                 VALUES (:code, :name, :description, :is_active)'
            );
            $statement->execute([
                'code' => $payload['code'],
                'name' => $payload['name'],
                'description' => $payload['description'] !== '' ? $payload['description'] : null,
                'is_active' => $payload['is_active'],
            ]);

            $phaseId = (int) $this->db->lastInsertId();
        } catch (Throwable $exception) {
            throw new HttpException('Unable to create the deployment phase at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $phase = $this->db->prepare(
            'SELECT id, code, name, description, is_active, created_at, updated_at
             FROM deployment_phases
             WHERE id = :id
             LIMIT 1'
        );
        $phase->execute(['id' => $phaseId]);
        $phaseRecord = $phase->fetch() ?: null;

        $this->audit->log(
            $request,
            (int) $user['id'],
            'deployment_phase',
            $phaseId,
            'create',
            null,
            $phaseRecord
        );

        Response::json([
            'success' => true,
            'message' => 'Deployment phase created successfully.',
            'data' => [
                'deployment_phase' => $phaseRecord,
            ],
        ], 201);
    }

    public function updateDeploymentPhase(Request $request): void
    {
        $user = $this->requireAdmin($request);
        $phaseId = (int) $request->input('deployment_phase_id', 0);

        if ($phaseId < 1) {
            throw new ValidationException('Please correct the highlighted fields.', [
                'deployment_phase_id' => 'Select a valid deployment phase.',
            ]);
        }

        $beforeStatement = $this->db->prepare(
            'SELECT id, code, name, description, is_active, created_at, updated_at
             FROM deployment_phases
             WHERE id = :id
             LIMIT 1'
        );
        $beforeStatement->execute(['id' => $phaseId]);
        $before = $beforeStatement->fetch() ?: null;

        if (! is_array($before)) {
            throw new HttpException('Deployment phase not found.', 404);
        }

        $payload = [
            'code' => strtolower($request->string('code')),
            'name' => $request->string('name'),
            'description' => $request->string('description'),
            'is_active' => $request->boolean('is_active', true) ? 1 : 0,
        ];

        $errors = [];

        if ($payload['code'] === '') {
            $errors['code'] = 'Phase code is required.';
        } elseif (mb_strlen($payload['code']) > 50) {
            $errors['code'] = 'Phase code must be 50 characters or fewer.';
        }

        if ($payload['name'] === '') {
            $errors['name'] = 'Phase name is required.';
        } elseif (mb_strlen($payload['name']) > 120) {
            $errors['name'] = 'Phase name must be 120 characters or fewer.';
        }

        if ($payload['description'] !== '' && mb_strlen($payload['description']) > 255) {
            $errors['description'] = 'Description must be 255 characters or fewer.';
        }

        $existingPhase = $this->db->prepare(
            'SELECT id
             FROM deployment_phases
             WHERE LOWER(code) = LOWER(:code)
               AND id <> :id
             LIMIT 1'
        );
        $existingPhase->execute([
            'code' => $payload['code'],
            'id' => $phaseId,
        ]);

        if ($existingPhase->fetchColumn() !== false) {
            $errors['code'] = 'That phase code already exists.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        try {
            $statement = $this->db->prepare(
                'UPDATE deployment_phases
                 SET code = :code,
                     name = :name,
                     description = :description,
                     is_active = :is_active,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = :id
                 LIMIT 1'
            );
            $statement->execute([
                'id' => $phaseId,
                'code' => $payload['code'],
                'name' => $payload['name'],
                'description' => $payload['description'] !== '' ? $payload['description'] : null,
                'is_active' => $payload['is_active'],
            ]);
        } catch (Throwable $exception) {
            throw new HttpException('Unable to update the deployment phase at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $afterStatement = $this->db->prepare(
            'SELECT id, code, name, description, is_active, created_at, updated_at
             FROM deployment_phases
             WHERE id = :id
             LIMIT 1'
        );
        $afterStatement->execute(['id' => $phaseId]);
        $after = $afterStatement->fetch() ?: null;

        $this->audit->log(
            $request,
            (int) $user['id'],
            'deployment_phase',
            $phaseId,
            'update',
            $before,
            $after
        );

        Response::json([
            'success' => true,
            'message' => 'Deployment phase updated successfully.',
            'data' => [
                'deployment_phase' => $after,
            ],
        ]);
    }

    public function createProvincialTarget(Request $request): void
    {
        $user = $this->requireAdmin($request);

        $payload = [
            'province_id' => (int) $request->input('province_id', 0),
            'deployment_phase_id' => (int) $request->input('deployment_phase_id', 0),
            'target' => (int) $request->input('target', 0),
            'start_date' => $request->string('start_date'),
            'end_date' => $request->string('end_date'),
        ];

        $errors = [];

        if ($payload['province_id'] < 1 || ! $this->recordExists('provinces', $payload['province_id'])) {
            $errors['province_id'] = 'Select a valid province.';
        }

        if ($payload['deployment_phase_id'] < 1 || ! $this->recordExists('deployment_phases', $payload['deployment_phase_id'])) {
            $errors['deployment_phase_id'] = 'Select a valid deployment phase.';
        }

        if ($payload['target'] < 0) {
            $errors['target'] = 'Target must be zero or greater.';
        }

        if (! $this->isValidDate($payload['start_date'])) {
            $errors['start_date'] = 'Enter a valid start date.';
        }

        if (! $this->isValidDate($payload['end_date'])) {
            $errors['end_date'] = 'Enter a valid end date.';
        }

        if (
            ! isset($errors['start_date'], $errors['end_date']) &&
            $payload['start_date'] !== '' &&
            $payload['end_date'] !== '' &&
            $payload['start_date'] > $payload['end_date']
        ) {
            $errors['end_date'] = 'End date must be on or after the start date.';
        }

        $duplicateStatement = $this->db->prepare(
            'SELECT id
             FROM provincial_targets
             WHERE province_id = :province_id
               AND deployment_phase_id = :deployment_phase_id
             LIMIT 1'
        );
        $duplicateStatement->execute([
            'province_id' => $payload['province_id'],
            'deployment_phase_id' => $payload['deployment_phase_id'],
        ]);

        if ($duplicateStatement->fetchColumn() !== false) {
            $errors['deployment_phase_id'] = 'A target already exists for this province and deployment phase.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        try {
            $statement = $this->db->prepare(
                'INSERT INTO provincial_targets (
                    province_id,
                    deployment_phase_id,
                    target,
                    start_date,
                    end_date,
                    created_by,
                    updated_by
                 ) VALUES (
                    :province_id,
                    :deployment_phase_id,
                    :target,
                    :start_date,
                    :end_date,
                    :created_by,
                    :updated_by
                 )'
            );

            $statement->execute([
                'province_id' => $payload['province_id'],
                'deployment_phase_id' => $payload['deployment_phase_id'],
                'target' => $payload['target'],
                'start_date' => $payload['start_date'],
                'end_date' => $payload['end_date'],
                'created_by' => (int) $user['id'],
                'updated_by' => (int) $user['id'],
            ]);

            $targetId = (int) $this->db->lastInsertId();
        } catch (Throwable $exception) {
            throw new HttpException('Unable to create the provincial target at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $targetStatement = $this->db->prepare(
            'SELECT
                pt.id,
                pt.target,
                pt.start_date,
                pt.end_date,
                pt.created_at,
                prov.id AS province_id,
                prov.name AS province_name,
                dp.id AS deployment_phase_id,
                dp.name AS phase_name
             FROM provincial_targets pt
             INNER JOIN provinces prov ON prov.id = pt.province_id
             INNER JOIN deployment_phases dp ON dp.id = pt.deployment_phase_id
             WHERE pt.id = :id
             LIMIT 1'
        );
        $targetStatement->execute(['id' => $targetId]);
        $target = $targetStatement->fetch() ?: null;

        $this->audit->log(
            $request,
            (int) $user['id'],
            'provincial_target',
            $targetId,
            'create',
            null,
            $target
        );

        Response::json([
            'success' => true,
            'message' => 'Provincial target created successfully.',
            'data' => [
                'provincial_target' => $target,
            ],
        ], 201);
    }

    private function recordExists(string $table, int $id): bool
    {
        $statement = $this->db->prepare("SELECT id FROM {$table} WHERE id = :id LIMIT 1");
        $statement->execute(['id' => $id]);

        return $statement->fetchColumn() !== false;
    }

    private function isValidDate(string $value): bool
    {
        if ($value === '') {
            return false;
        }

        $date = \DateTimeImmutable::createFromFormat('Y-m-d', $value);

        return $date !== false && $date->format('Y-m-d') === $value;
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
