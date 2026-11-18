<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Core\Request;
use App\Support\Access;
use PDOException;

/**
 * User provisioning for the three staff personas (SRS section 2).
 */
final class StaffUserService extends BaseService
{
    /** GET /users */
    public function list(Request $request): void
    {
        $this->access->require($request, [Access::ADMIN]);
        [$page, $perPage] = $this->pagination($request, 25);

        $where = ['u.deleted_at IS NULL'];
        $params = [];

        if (($search = $request->string('search')) !== '') {
            $where[] = '(u.first_name LIKE :search OR u.last_name LIKE :search OR u.email LIKE :search OR u.username LIKE :search)';
            $params['search'] = '%' . $search . '%';
        }

        if (($role = $request->string('role')) !== '') {
            $where[] = 'r.code = :role';
            $params['role'] = $role;
        }

        if (($status = $request->string('status')) !== '') {
            $where[] = 'u.account_status = :status';
            $params['status'] = $status;
        }

        $from = 'FROM users u
                 INNER JOIN roles r ON r.id = u.role_id
                 LEFT JOIN provinces p ON p.id = u.province_id
                 LEFT JOIN job_titles jt ON jt.id = u.job_title_id
                 WHERE ' . implode(' AND ', $where);

        $result = $this->paginate(
            'SELECT COUNT(*) ' . $from,
            'SELECT u.id, u.first_name, u.last_name, u.username, u.email, u.phone, u.account_status, u.last_login_at,
                    u.province_id, p.name AS province_name, u.job_title_id, jt.title AS job_title,
                    r.code AS role_code, r.name AS role_name,
                    (SELECT COUNT(*) FROM training_event_trainers tet WHERE tet.user_id = u.id) AS cohort_count
             ' . $from . ' ORDER BY u.first_name, u.last_name',
            $params,
            $page,
            $perPage
        );

        $result['items'] = array_map(static function (array $row): array {
            $row['persona'] = Access::personaFor((string) $row['role_code']);

            return $row;
        }, $result['items']);

        $result['job_titles'] = $this->fetchAll('SELECT id, title FROM job_titles ORDER BY title');

        $this->ok($result);
    }

    /** POST /users/save */
    public function save(Request $request): void
    {
        $actor = $this->access->require($request, [Access::ADMIN]);
        $id = $this->intInput($request, 'id');
        $roleCode = $request->string('role');
        $password = $request->string('password');

        $payload = [
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'email' => strtolower($request->string('email')),
            'phone' => $request->string('phone'),
            'province_id' => $this->nullableInt($request->input('province_id')),
            'job_title_id' => $this->nullableInt($request->input('job_title_id')),
            'account_status' => $request->string('account_status', 'active') ?: 'active',
        ];

        $errors = [];

        if ($payload['first_name'] === '') {
            $errors['first_name'] = 'First name is required.';
        }

        if ($payload['last_name'] === '') {
            $errors['last_name'] = 'Last name is required.';
        }

        if (filter_var($payload['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address.';
        }

        if (! in_array($roleCode, Access::STAFF, true)) {
            $errors['role'] = 'Select a role.';
        }

        if (! in_array($payload['account_status'], ['active', 'suspended', 'disabled', 'pending'], true)) {
            $errors['account_status'] = 'Select a valid status.';
        }

        if ($id === 0 || $password !== '') {
            if (mb_strlen($password) < 8 || ! preg_match('/[A-Z]/', $password) || ! preg_match('/[a-z]/', $password) || ! preg_match('/\d/', $password)) {
                $errors['password'] = 'Use at least 8 characters with upper-case, lower-case and a number.';
            }
        }

        if ($id === (int) $actor['id'] && ($roleCode !== Access::ADMIN || $payload['account_status'] !== 'active')) {
            $errors['role'] = 'You cannot remove your own administrator access.';
        }

        $this->failIfErrors($errors);

        $payload['role_id'] = (int) $this->fetchValue('SELECT id FROM roles WHERE code = :code', ['code' => $roleCode]);
        $payload['phone'] = $payload['phone'] !== '' ? $payload['phone'] : null;

        try {
            if ($id > 0) {
                $before = $this->fetchOne('SELECT id, first_name, last_name, email, role_id, account_status FROM users WHERE id = :id AND deleted_at IS NULL', ['id' => $id]);

                if ($before === null) {
                    $this->notFound('User');
                }

                $this->execute(
                    'UPDATE users SET first_name = :first_name, last_name = :last_name, email = :email, phone = :phone,
                        province_id = :province_id, job_title_id = :job_title_id, account_status = :account_status, role_id = :role_id
                     WHERE id = :id',
                    $payload + ['id' => $id]
                );

                if ($password !== '') {
                    $this->execute(
                        'UPDATE users SET password_hash = :hash, password_changed_at = CURRENT_TIMESTAMP WHERE id = :id',
                        ['hash' => password_hash($password, PASSWORD_DEFAULT), 'id' => $id]
                    );
                    $this->execute('DELETE FROM user_remember_tokens WHERE user_id = :id', ['id' => $id]);
                }

                $this->audit->log($request, (int) $actor['id'], 'user', $id, 'update', $before, $payload + ['password_reset' => $password !== '']);
            } else {
                $username = $this->uniqueUsername($payload['email']);
                $this->execute(
                    'INSERT INTO users (role_id, province_id, job_title_id, first_name, last_name, username, email, phone,
                                        password_hash, account_status, email_verified_at, password_changed_at)
                     VALUES (:role_id, :province_id, :job_title_id, :first_name, :last_name, :username, :email, :phone,
                             :password_hash, :account_status, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)',
                    $payload + ['username' => $username, 'password_hash' => password_hash($password, PASSWORD_DEFAULT)]
                );
                $id = (int) $this->db->lastInsertId();
                $this->audit->log($request, (int) $actor['id'], 'user', $id, 'create', null, $payload + ['username' => $username]);
            }
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000') {
                $this->failIfErrors(['email' => 'Another account already uses this email address.']);
            }

            throw $exception;
        }

        $this->ok(['id' => $id], 'User saved.');
    }

    /** POST /me/profile  {first_name, last_name, email, phone} - any signed-in staff member */
    public function updateOwnProfile(Request $request): void
    {
        $user = $this->access->require($request);
        $data = [
            'first_name' => $request->string('first_name'),
            'last_name' => $request->string('last_name'),
            'email' => strtolower($request->string('email')),
            'phone' => $request->string('phone'),
        ];
        $errors = [];

        if ($data['first_name'] === '') {
            $errors['first_name'] = 'First name is required.';
        }

        if ($data['last_name'] === '') {
            $errors['last_name'] = 'Last name is required.';
        }

        if (filter_var($data['email'], FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter a valid email address.';
        } elseif ($this->fetchValue('SELECT id FROM users WHERE email = :email AND id <> :id', ['email' => $data['email'], 'id' => (int) $user['id']]) !== null) {
            $errors['email'] = 'Another account already uses this email address.';
        }

        $this->failIfErrors($errors);
        $data['phone'] = $data['phone'] !== '' ? $data['phone'] : null;

        $this->execute(
            'UPDATE users SET first_name = :first_name, last_name = :last_name, email = :email, phone = :phone WHERE id = :id',
            $data + ['id' => (int) $user['id']]
        );
        $this->audit->log($request, (int) $user['id'], 'profile', (int) $user['id'], 'update', [
            'first_name' => $user['first_name'], 'last_name' => $user['last_name'], 'email' => $user['email'], 'phone' => $user['phone'],
        ], $data);

        $this->ok(null, 'Your profile has been updated.');
    }

    /** POST /me/password  {current_password, password, password_confirmation} */
    public function changeOwnPassword(Request $request): void
    {
        $user = $this->access->require($request);
        $current = $request->string('current_password');
        $password = $request->string('password');
        $errors = [];

        if (! password_verify($current, (string) $user['password_hash'])) {
            $errors['current_password'] = 'Your current password is incorrect.';
        }

        if (mb_strlen($password) < 8 || ! preg_match('/[A-Z]/', $password) || ! preg_match('/[a-z]/', $password) || ! preg_match('/\d/', $password)) {
            $errors['password'] = 'Use at least 8 characters with upper-case, lower-case and a number.';
        }

        if ($password !== $request->string('password_confirmation')) {
            $errors['password_confirmation'] = 'The passwords do not match.';
        }

        $this->failIfErrors($errors);

        $this->execute(
            'UPDATE users SET password_hash = :hash, password_changed_at = CURRENT_TIMESTAMP WHERE id = :id',
            ['hash' => password_hash($password, PASSWORD_DEFAULT), 'id' => (int) $user['id']]
        );
        $this->execute('DELETE FROM user_remember_tokens WHERE user_id = :id', ['id' => (int) $user['id']]);
        $this->audit->log($request, (int) $user['id'], 'profile', (int) $user['id'], 'change_password');

        $this->ok(null, 'Your password has been changed.');
    }

    private function uniqueUsername(string $email): string
    {
        $base = preg_replace('/[^a-z0-9._-]/', '', strtolower(strstr($email, '@', true) ?: 'user')) ?: 'user';
        $candidate = $base;
        $suffix = 1;

        while ($this->fetchValue('SELECT id FROM users WHERE username = :username', ['username' => $candidate]) !== null) {
            $candidate = $base . (++$suffix);
        }

        return $candidate;
    }
}
