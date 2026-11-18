<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Support\AuditLogger;
use App\Support\Database;
use PDO;
use Throwable;

final class ProfileService
{
    private const EDITABLE_ROLE_CODES = ['admin', 'supervisor', 'itsm'];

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

    public function update(Request $request): void
    {
        $authenticatedUser = $this->auth->resolveAuthenticatedUser($request);

        if ($authenticatedUser === null) {
            throw new HttpException('Unauthenticated.', 401);
        }

        if (! in_array($authenticatedUser['role_code'] ?? null, self::EDITABLE_ROLE_CODES, true)) {
            throw new HttpException('Your profile is view-only for this role.', 403);
        }

        $userId = (int) $authenticatedUser['id'];
        $currentRecord = $this->users->findById($userId);

        if ($currentRecord === null) {
            throw new HttpException('Profile record not found.', 404);
        }

        $payload = [
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'job_title_id' => (int) $request->input('job_title_id', 0),
            'organization_id' => (int) $request->input('organization_id', 0),
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
            'phone' => $request->string('phone'),
            'username' => strtolower($request->string('username')),
            'email' => strtolower($request->string('email')),
            'password' => $request->string('password'),
            'password_confirmation' => $request->string('password_confirmation'),
        ];

        $errors = $this->validatePayload($payload);

        $existingUsername = $this->users->findByUsername($payload['username']);
        if ($existingUsername !== null && (int) $existingUsername['id'] !== $userId) {
            $errors['username'] = 'That username is already taken.';
        }

        $existingEmail = $this->users->findByEmail($payload['email']);
        if ($existingEmail !== null && (int) $existingEmail['id'] !== $userId) {
            $errors['email'] = 'That email address is already in use.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        $before = $this->transformUser($currentRecord);

        try {
            $this->db->beginTransaction();
            $this->users->updateOwnProfile($userId, $payload);

            if ($payload['password'] !== '') {
                $this->users->updatePassword($userId, password_hash($payload['password'], PASSWORD_DEFAULT));
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to update your profile at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $updatedRecord = $this->users->findById($userId);

        $this->audit->log(
            $request,
            $userId,
            'profile',
            $userId,
            'update',
            $before,
            $updatedRecord ? $this->transformUser($updatedRecord) : null
        );

        Response::json([
            'success' => true,
            'message' => $payload['password'] !== ''
                ? 'Profile and password updated successfully.'
                : 'Profile updated successfully.',
            'data' => [
                'user' => $updatedRecord ? $this->transformUser($updatedRecord) : null,
            ],
        ]);
    }

    private function validatePayload(array $payload): array
    {
        $errors = [];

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

        $wantsPasswordChange = $payload['password'] !== '' || $payload['password_confirmation'] !== '';

        if ($wantsPasswordChange) {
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
            'role' => [
                'code' => $user['role_code'] ?? null,
                'name' => $user['role_name'] ?? null,
            ],
            'account_status' => $user['account_status'] ?? null,
            'organization' => [
                'id' => $user['organization_id'] !== null ? (int) $user['organization_id'] : null,
                'name' => $user['organization_name'] ?? null,
            ],
            'job_title' => [
                'id' => $user['job_title_id'] !== null ? (int) $user['job_title_id'] : null,
                'name' => $user['job_title_name'] ?? null,
            ],
            'province' => [
                'id' => $user['province_id'] !== null ? (int) $user['province_id'] : null,
                'name' => $user['province_name'] ?? null,
            ],
            'district' => [
                'id' => $user['district_id'] !== null ? (int) $user['district_id'] : null,
                'name' => $user['district_name'] ?? null,
            ],
            'facility' => [
                'id' => $user['facility_id'] !== null ? (int) $user['facility_id'] : null,
                'name' => $user['facility_name'] ?? null,
            ],
        ];
    }
}
