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
use App\Support\EmailService;
use PDO;
use Throwable;

final class SiteTrainersService
{
    public function __construct(
        private readonly PDO $db,
        private readonly UserRepository $users,
        private readonly AuthService $auth,
        private readonly AuditLogger $audit,
        private readonly EmailService $mail,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self($db, new UserRepository($db), AuthService::make(), new AuditLogger($db), new EmailService());
    }

    public function list(Request $request): void
    {
        $this->requireAdmin($request);

        $results = $this->users->paginatedTrainers([
            'page' => (int) $request->input('page', 1),
            'per_page' => (int) $request->input('per_page', 10),
            'search' => $request->string('search'),
            'status' => $request->string('status'),
        ]);

        Response::json([
            'success' => true,
            'message' => 'Site trainers loaded successfully.',
            'data' => [
                'items' => array_map(
                    fn (array $trainer): array => $this->transformTrainer($trainer),
                    $results['items']
                ),
                'pagination' => $results['pagination'],
            ],
        ]);
    }

    public function updateStatus(Request $request): void
    {
        $actor = $this->requireAdmin($request);

        $trainerId = (int) $request->input('trainer_id', 0);
        $action = $request->string('action');

        if ($trainerId < 1) {
            throw new ValidationException('A valid trainer is required.', [
                'trainer_id' => 'Select a valid trainer.',
            ]);
        }

        $statusMap = [
            'grant' => 'active',
            'deny' => 'disabled',
        ];

        if (! isset($statusMap[$action])) {
            throw new ValidationException('Invalid trainer action.', [
                'action' => 'Choose either grant or deny.',
            ]);
        }

        $trainer = $this->users->findTrainerById($trainerId);

        if ($trainer === null) {
            throw new HttpException('Trainer record not found.', 404);
        }

        $before = $this->transformTrainer($trainer);

        $this->users->updateTrainerStatus($trainerId, $statusMap[$action]);
        $updated = $this->users->findTrainerById($trainerId);

        $this->audit->log(
            $request,
            (int) $actor['id'],
            'site_trainer',
            $trainerId,
            $action === 'grant' ? 'grant_access' : 'deny_access',
            $before,
            $updated ? $this->transformTrainer($updated) : null
        );

        if ($updated !== null) {
            $this->notifyTrainerOfAccessDecision($updated, $action, $actor);
        }

        Response::json([
            'success' => true,
            'message' => $action === 'grant'
                ? 'Trainer access granted successfully.'
                : 'Trainer access denied successfully.',
            'data' => [
                'trainer' => $updated ? $this->transformTrainer($updated) : null,
            ],
        ]);
    }

    public function update(Request $request): void
    {
        $actor = $this->requireAdmin($request);

        $payload = [
            'id' => (int) $request->input('trainer_id', 0),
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

        $trainer = $this->users->findTrainerById($payload['id']);

        if ($trainer === null) {
            throw new HttpException('Trainer record not found.', 404);
        }

        $before = $this->transformTrainer($trainer);

        $passwordChangeRequested = $payload['password'] !== '' || $payload['password_confirmation'] !== '';

        if ($passwordChangeRequested && ($actor['role_code'] ?? null) !== 'admin') {
            throw new HttpException('Only administrators can update trainer passwords.', 403);
        }

        $errors = $this->validateUpdatePayload($payload, $passwordChangeRequested);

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
            $this->users->updateTrainer($payload);

            if ($passwordChangeRequested) {
                $this->users->updatePassword($payload['id'], password_hash($payload['password'], PASSWORD_DEFAULT));
            }

            $this->db->commit();
        } catch (Throwable $exception) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new HttpException('Unable to update the trainer at the moment.', 500, [
                'details' => $exception->getMessage(),
            ]);
        }

        $updated = $this->users->findTrainerById($payload['id']);

        $this->audit->log(
            $request,
            (int) $actor['id'],
            'site_trainer',
            $payload['id'],
            'update',
            $before,
            $updated ? $this->transformTrainer($updated) : null
        );

        Response::json([
            'success' => true,
            'message' => 'Trainer profile updated successfully.',
            'data' => [
                'trainer' => $updated ? $this->transformTrainer($updated) : null,
            ],
        ]);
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

    private function validateUpdatePayload(array $payload, bool $validatePassword = false): array
    {
        $errors = [];

        if ($payload['id'] < 1) {
            $errors['trainer_id'] = 'A valid trainer is required.';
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
            $errors['phone'] = 'Phone number is required.';
        }

        if ($payload['username'] === '') {
            $errors['username'] = 'Username is required.';
        }

        if ($payload['email'] === '' || filter_var($payload['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address.';
        }

        if ($validatePassword) {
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

    private function transformTrainer(array $trainer): array
    {
        return [
            'id' => (int) $trainer['id'],
            'first_name' => $trainer['first_name'],
            'last_name' => $trainer['last_name'],
            'full_name' => trim($trainer['first_name'] . ' ' . $trainer['last_name']),
            'username' => $trainer['username'],
            'email' => $trainer['email'],
            'phone' => $trainer['phone'],
            'trainer_type' => $trainer['trainer_type'] ?? null,
            'account_status' => $trainer['account_status'],
            'organization' => [
                'id' => $trainer['organization_id'] !== null ? (int) $trainer['organization_id'] : null,
                'name' => $trainer['organization_name'],
            ],
            'job_title' => [
                'id' => $trainer['job_title_id'] !== null ? (int) $trainer['job_title_id'] : null,
                'name' => $trainer['job_title_name'],
            ],
            'province' => [
                'id' => $trainer['province_id'] !== null ? (int) $trainer['province_id'] : null,
                'name' => $trainer['province_name'],
            ],
            'district' => [
                'id' => $trainer['district_id'] !== null ? (int) $trainer['district_id'] : null,
                'name' => $trainer['district_name'],
            ],
            'facility' => [
                'id' => $trainer['facility_id'] !== null ? (int) $trainer['facility_id'] : null,
                'name' => $trainer['facility_name'],
            ],
            'supervisor' => [
                'id' => $trainer['supervisor_user_id'] !== null ? (int) $trainer['supervisor_user_id'] : null,
                'name' => $trainer['supervisor_name'],
                'email' => $trainer['supervisor_email'] ?? null,
            ],
            'created_at' => $trainer['created_at'],
            'updated_at' => $trainer['updated_at'],
        ];
    }

    private function notifyTrainerOfAccessDecision(array $trainer, string $action, array $actor): void
    {
        $email = trim((string) ($trainer['email'] ?? ''));

        if ($email === '') {
            return;
        }

        $trainerName = trim((string) (($trainer['first_name'] ?? '') . ' ' . ($trainer['last_name'] ?? '')));
        $actorName = trim((string) (($actor['first_name'] ?? '') . ' ' . ($actor['last_name'] ?? '')));

        try {
            $this->mail->sendTrainerAccessStatusNotification(
                $email,
                $trainerName,
                $action,
                $actorName !== '' ? $actorName : 'Supervising team',
            );
        } catch (Throwable $exception) {
            error_log('[mail.error] trainer_access_status_notification ' . $exception->getMessage());
        }
    }
}
