<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Support\Database;
use PDO;
use Throwable;

final class RegistrationService
{
    public function __construct(
        private readonly PDO $db,
        private readonly UserRepository $users,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, new UserRepository($db));
    }

    public function register(Request $request): void
    {
        $payload = [
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'job_title_id' => (int) $request->input('job_title_id', 0),
            'organization_id' => (int) $request->input('organization_id', 0),
            'province_id' => (int) $request->input('province_id', 0),
            'district_id' => (int) $request->input('district_id', 0),
            'facility_id' => (int) $request->input('facility_id', 0),
            'supervisor_user_id' => (int) $request->input('supervisor_user_id', 0),
            'trainer_type' => $request->string('trainer_type'),
            'phone' => $request->string('phone'),
            'username' => strtolower($request->string('username')),
            'email' => strtolower($request->string('email')),
            'password' => $request->string('password'),
            'password_confirmation' => $request->string('password_confirmation'),
        ];

        $errors = $this->validate($payload);

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        if ($this->users->findByUsername($payload['username']) !== null) {
            throw new ValidationException('Please correct the highlighted fields.', [
                'username' => 'That username is already taken.',
            ]);
        }

        if ($this->users->findByEmail($payload['email']) !== null) {
            throw new ValidationException('Please correct the highlighted fields.', [
                'email' => 'That email address is already in use.',
            ]);
        }

        $trainerRoleId = $this->users->roleIdByCode('trainer');

        if ($trainerRoleId === null) {
            throw new HttpException('Trainer role is not configured.', 500);
        }

        try {
            $this->db->beginTransaction();

            $this->users->createPendingTrainer([
                'role_id' => $trainerRoleId,
                'organization_id' => $payload['organization_id'],
                'job_title_id' => $payload['job_title_id'],
                'supervisor_user_id' => $payload['supervisor_user_id'],
                'province_id' => $payload['province_id'],
                'district_id' => $payload['district_id'],
                'facility_id' => $payload['facility_id'],
                'first_name' => $payload['first_name'],
                'last_name' => $payload['last_name'],
                'username' => $payload['username'],
                'email' => $payload['email'],
                'phone' => $payload['phone'],
                'trainer_type' => $payload['trainer_type'],
                'password_hash' => password_hash($payload['password'], PASSWORD_DEFAULT),
            ]);

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to create the registration at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        Response::json([
            'success' => true,
            'message' => 'Registration submitted successfully. Your account is pending approval.',
        ], 201);
    }

    private function validate(array $payload): array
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

        if ($payload['supervisor_user_id'] < 1 || ! $this->users->idExists('users', $payload['supervisor_user_id'])) {
            $errors['supervisor_user_id'] = 'Select a valid supervisor.';
        }

        if (! in_array($payload['trainer_type'], ['champion', 'facility_trainer'], true)) {
            $errors['trainer_type'] = 'Select the type of trainer.';
        }

        if ($payload['phone'] === '') {
            $errors['phone'] = 'Contact number is required.';
        }

        if ($payload['username'] === '') {
            $errors['username'] = 'Username is required.';
        }

        if ($payload['email'] === '' || filter_var($payload['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address.';
        }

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

        return $errors;
    }
}
