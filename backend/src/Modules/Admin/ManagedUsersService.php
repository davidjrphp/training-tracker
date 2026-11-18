<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Modules\Auth\AuthService;
use App\Modules\Auth\UserRepository;
use App\Support\AuditLogger;
use App\Support\Database;
use PDO;
use Throwable;

final class ManagedUsersService
{
    public function __construct(
        private readonly PDO $db,
        private readonly UserRepository $users,
        private readonly AuthService $auth,
        private readonly AuditLogger $audit,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, new UserRepository($db), AuthService::make(), new AuditLogger($db));
    }

    public function list(Request $request, string $roleCode, string $successMessage): void
    {
        $this->requireAdmin($request);
        $this->assertManagedRole($roleCode);

        $results = $this->users->paginatedUsersByRole($roleCode, [
            'page' => (int) $request->input('page', 1),
            'per_page' => (int) $request->input('per_page', 10),
            'search' => $request->string('search'),
            'status' => $request->string('status'),
        ]);

        Response::json([
            'success' => true,
            'message' => $successMessage,
            'data' => [
                'items' => array_map(
                    fn (array $user): array => $this->transformUser($user),
                    $results['items']
                ),
                'pagination' => $results['pagination'],
            ],
        ]);
    }

    public function create(Request $request, string $roleCode, string $entityLabel): void
    {
        $actor = $this->requireAdmin($request);
        $this->assertManagedRole($roleCode);

        $payload = [
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'job_title_id' => (int) $request->input('job_title_id', 0),
            'organization_id' => (int) $request->input('organization_id', 0),
            'technical_lane_id' => (int) $request->input('technical_lane_id', 0),
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
            'phone' => $request->string('phone'),
            'username' => strtolower($request->string('username')),
            'email' => strtolower($request->string('email')),
            'password' => $request->string('password'),
            'password_confirmation' => $request->string('password_confirmation'),
        ];

        $errors = $this->validatePayload($payload, true, $roleCode);

        if ($this->users->findByUsername($payload['username']) !== null) {
            $errors['username'] = 'That username is already taken.';
        }

        if ($this->users->findByEmail($payload['email']) !== null) {
            $errors['email'] = 'That email address is already in use.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        $roleId = $this->users->roleIdByCode($roleCode);

        if ($roleId === null) {
            throw new HttpException('The selected role is not configured.', 500);
        }

        try {
            $this->db->beginTransaction();

            $userId = $this->users->createManagedUser([
                'role_id' => $roleId,
                'organization_id' => $payload['organization_id'],
                'job_title_id' => $payload['job_title_id'],
                'technical_lane_id' => $roleCode === 'supervisor' ? $payload['technical_lane_id'] : null,
                'province_id' => $payload['province_id'],
                'district_id' => $payload['district_id'],
                'facility_id' => $payload['facility_id'],
                'first_name' => $payload['first_name'],
                'last_name' => $payload['last_name'],
                'username' => $payload['username'],
                'email' => $payload['email'],
                'phone' => $payload['phone'],
                'password_hash' => password_hash($payload['password'], PASSWORD_DEFAULT),
                'account_status' => 'active',
            ]);

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to create the user at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $createdUser = $this->users->findManagedUserByRoleAndId($roleCode, $userId);

        $this->audit->log(
            $request,
            (int) $actor['id'],
            $roleCode,
            $userId,
            'create',
            null,
            $createdUser ? $this->transformUser($createdUser) : null
        );

        Response::json([
            'success' => true,
            'message' => $entityLabel . ' account created successfully.',
        ], 201);
    }

    public function update(Request $request, string $roleCode, string $entityLabel): void
    {
        $actor = $this->requireAdmin($request);
        $this->assertManagedRole($roleCode);

        $payload = [
            'id' => (int) $request->input('user_id', 0),
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'job_title_id' => (int) $request->input('job_title_id', 0),
            'organization_id' => (int) $request->input('organization_id', 0),
            'technical_lane_id' => (int) $request->input('technical_lane_id', 0),
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
            'phone' => $request->string('phone'),
            'username' => strtolower($request->string('username')),
            'email' => strtolower($request->string('email')),
            'password' => $request->string('password'),
            'password_confirmation' => $request->string('password_confirmation'),
        ];

        $user = $this->users->findManagedUserByRoleAndId($roleCode, $payload['id']);

        if ($user === null) {
            throw new HttpException($entityLabel . ' record not found.', 404);
        }

        $before = $this->transformUser($user);

        $passwordChangeRequested = $payload['password'] !== '' || $payload['password_confirmation'] !== '';

        if ($passwordChangeRequested && ($actor['role_code'] ?? null) !== 'admin') {
            throw new HttpException('Only administrators can update user passwords.', 403);
        }

        $errors = $this->validatePayload($payload, $passwordChangeRequested, $roleCode);

        $existingUsername = $this->users->findByUsername($payload['username']);
        if ($existingUsername !== null && (int) $existingUsername['id'] !== $payload['id']) {
            $errors['username'] = 'That username is already taken.';
        }

        $existingEmail = $this->users->findByEmail($payload['email']);
        if ($existingEmail !== null && (int) $existingEmail['id'] !== $payload['id']) {
            $errors['email'] = 'That email address is already in use.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        try {
            $this->db->beginTransaction();
            $this->users->updateManagedUser($roleCode, [
                ...$payload,
                'technical_lane_id' => $roleCode === 'supervisor' ? $payload['technical_lane_id'] : null,
            ]);

            if ($passwordChangeRequested) {
                $this->users->updatePassword($payload['id'], password_hash($payload['password'], PASSWORD_DEFAULT));
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to update the user at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $updated = $this->users->findManagedUserByRoleAndId($roleCode, $payload['id']);

        $this->audit->log(
            $request,
            (int) $actor['id'],
            $roleCode,
            $payload['id'],
            'update',
            $before,
            $updated ? $this->transformUser($updated) : null
        );

        Response::json([
            'success' => true,
            'message' => $entityLabel . ' updated successfully.',
            'data' => [
                'user' => $updated ? $this->transformUser($updated) : null,
            ],
        ]);
    }

    public function delete(Request $request, string $roleCode, string $entityLabel): void
    {
        $actor = $this->requireAdmin($request);
        $this->assertManagedRole($roleCode);

        $userId = (int) $request->input('user_id', 0);

        if ($userId < 1) {
            throw new ValidationException('A valid user is required.', [
                'user_id' => 'Select a valid record.',
            ]);
        }

        $user = $this->users->findManagedUserByRoleAndId($roleCode, $userId);

        if ($user === null) {
            throw new HttpException($entityLabel . ' record not found.', 404);
        }

        $before = $this->transformUser($user);

        try {
            $this->db->beginTransaction();
            $this->users->softDeleteManagedUser($roleCode, $userId);
            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to delete the user at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $this->audit->log(
            $request,
            (int) $actor['id'],
            $roleCode,
            $userId,
            'delete',
            $before,
            null
        );

        Response::json([
            'success' => true,
            'message' => $entityLabel . ' deleted successfully.',
        ]);
    }

    private function validatePayload(array $payload, bool $requirePassword = true, ?string $roleCode = null): array
    {
        $errors = [];

        if (isset($payload['id']) && $payload['id'] < 1) {
            $errors['user_id'] = 'A valid user is required.';
        }

        if ($payload['first_name'] === '') {
            $errors['first_name'] = 'First name is required.';
        }

        if ($payload['last_name'] === '') {
            $errors['last_name'] = 'Last name is required.';
        }

        if ($payload['job_title_id'] < 1 || ! $this->users->idExists('job_titles', $payload['job_title_id'])) {
            $errors['job_title_id'] = 'Select a valid job title.';
        }

        if ($payload['organization_id'] < 1 || ! $this->users->idExists('organizations', $payload['organization_id'])) {
            $errors['organization_id'] = 'Select a valid organization.';
        }

        if (
            $roleCode === 'supervisor' &&
            $this->users->usersTableHasColumn('technical_lane_id') &&
            ($payload['technical_lane_id'] < 1 || ! $this->users->idExists('technical_lanes', $payload['technical_lane_id']))
        ) {
            $errors['technical_lane_id'] = 'Select a valid technical lane.';
        }

        if ($payload['province_id'] < 1 || ! $this->users->idExists('provinces', $payload['province_id'])) {
            $errors['province_id'] = 'Select a valid province.';
        }

        if (
            $payload['district_id'] < 1 ||
            ! $this->users->idExists('districts', $payload['district_id']) ||
            ! $this->users->districtBelongsToProvince($payload['district_id'], $payload['province_id'])
        ) {
            $errors['district_id'] = 'Select a valid district.';
        }

        if (
            $payload['facility_id'] < 1 ||
            ! $this->users->idExists('facilities', $payload['facility_id']) ||
            ! $this->users->facilityBelongsToDistrict($payload['facility_id'], $payload['district_id'])
        ) {
            $errors['facility_id'] = 'Select a valid facility.';
        }

        if ($payload['phone'] === '') {
            $errors['phone'] = 'Phone number is required.';
        }

        if ($payload['username'] === '') {
            $errors['username'] = 'Username is required.';
        }

        if ($payload['email'] === '' || filter_var($payload['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address.';
        }

        if ($requirePassword) {
            if (mb_strlen($payload['password']) < 8) {
                $errors['password'] = 'Password must be at least 8 characters long.';
            } elseif (! preg_match('/[A-Z]/', $payload['password'])) {
                $errors['password'] = 'Password must include at least one uppercase letter.';
            } elseif (! preg_match('/[a-z]/', $payload['password'])) {
                $errors['password'] = 'Password must include at least one lowercase letter.';
            } elseif (! preg_match('/[0-9]/', $payload['password'])) {
                $errors['password'] = 'Password must include at least one number.';
            }

            if ($payload['password_confirmation'] === '') {
                $errors['password_confirmation'] = 'Please confirm the password.';
            } elseif ($payload['password'] !== $payload['password_confirmation']) {
                $errors['password_confirmation'] = 'Password confirmation does not match.';
            }
        }

        return $errors;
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

    private function assertManagedRole(string $roleCode): void
    {
        if (! in_array($roleCode, ['supervisor', 'itsm'], true)) {
            throw new HttpException('Unsupported admin role request.', 400);
        }
    }

    private function transformUser(array $user): array
    {
        return [
            'id' => (int) $user['id'],
            'first_name' => $user['first_name'],
            'last_name' => $user['last_name'],
            'full_name' => trim($user['first_name'] . ' ' . $user['last_name']),
            'username' => $user['username'],
            'email' => $user['email'],
            'phone' => $user['phone'],
            'account_status' => $user['account_status'],
            'organization' => [
                'id' => $user['organization_id'] !== null ? (int) $user['organization_id'] : null,
                'name' => $user['organization_name'],
            ],
            'job_title' => [
                'id' => $user['job_title_id'] !== null ? (int) $user['job_title_id'] : null,
                'name' => $user['job_title_name'],
            ],
            'technical_lane' => [
                'id' => isset($user['technical_lane_id']) && $user['technical_lane_id'] !== null ? (int) $user['technical_lane_id'] : null,
                'code' => $user['technical_lane_code'] ?? null,
                'name' => $user['technical_lane_name'] ?? null,
            ],
            'province' => [
                'id' => $user['province_id'] !== null ? (int) $user['province_id'] : null,
                'name' => $user['province_name'],
            ],
            'district' => [
                'id' => $user['district_id'] !== null ? (int) $user['district_id'] : null,
                'name' => $user['district_name'],
            ],
            'facility' => [
                'id' => $user['facility_id'] !== null ? (int) $user['facility_id'] : null,
                'name' => $user['facility_name'],
            ],
            'created_at' => $user['created_at'],
            'updated_at' => $user['updated_at'],
        ];
    }
}
