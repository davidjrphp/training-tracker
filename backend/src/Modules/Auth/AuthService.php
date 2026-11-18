<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\HttpException;
use App\Core\Request;
use App\Core\Response;
use App\Core\ValidationException;
use App\Support\AuditLogger;
use App\Support\Database;
use App\Support\EmailService;
use App\Support\Env;
use DateInterval;
use DateTimeImmutable;
use PDO;
use Throwable;

final class AuthService
{
    private const SESSION_USER_ID = 'auth_user_id';

    public function __construct(
        private readonly PDO $db,
        private readonly UserRepository $users,
        private readonly PasswordResetRepository $passwordResets,
        private readonly RememberTokenRepository $rememberTokens,
        private readonly AuditLogger $audit,
        private readonly EmailService $mail,
    ) {
    }

    public static function make(): self
    {
        $db = Database::connection();

        return new self(
            $db,
            new UserRepository($db),
            new PasswordResetRepository($db),
            new RememberTokenRepository($db),
            new AuditLogger($db),
            new EmailService(),
        );
    }

    public function login(Request $request): void
    {
        $identifier = $request->string('identifier');
        $password = $request->string('password');
        $rememberMe = $request->boolean('remember_me');

        $errors = [];

        if ($identifier === '') {
            $errors['identifier'] = 'Username or email is required.';
        }

        if ($password === '') {
            $errors['password'] = 'Password is required.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        $user = $this->users->findByIdentifier($identifier);

        if ($user === null || ! password_verify($password, $user['password_hash'])) {
            throw new HttpException('Invalid login credentials.', 401, [
                'identifier' => 'The supplied username, email, or password is incorrect.',
            ]);
        }

        if (($user['account_status'] ?? '') !== 'active') {
            throw new HttpException('Your account is not active.', 403, [
                'account_status' => 'This account must be activated before sign in.',
            ]);
        }

        $this->establishSession((int) $user['id']);
        $this->users->updateLastLogin((int) $user['id']);

        if ($rememberMe) {
            $this->issueRememberToken((int) $user['id'], $request);
        } else {
            $this->forgetRememberToken($request);
        }

        $this->audit->log(
            $request,
            (int) $user['id'],
            'auth_session',
            (int) $user['id'],
            'login',
            null,
            [
                'username' => $user['username'] ?? null,
                'email' => $user['email'] ?? null,
                'role_code' => $user['role_code'] ?? null,
                'remember_me' => $rememberMe,
            ]
        );

        Response::json([
            'success' => true,
            'message' => 'Login successful.',
            'data' => [
                'user' => $this->transformUser($this->users->findById((int) $user['id']) ?? $user),
            ],
        ]);
    }

    public function me(Request $request): void
    {
        $user = $this->resolveAuthenticatedUser($request);

        if ($user === null) {
            throw new HttpException('Unauthenticated.', 401);
        }

        Response::json([
            'success' => true,
            'message' => 'Authenticated session.',
            'data' => [
                'user' => $this->transformUser($user),
            ],
        ]);
    }

    public function logout(Request $request): void
    {
        $user = $this->resolveAuthenticatedUser($request);

        $this->forgetRememberToken($request);
        $this->destroySession();

        if ($user !== null) {
            $this->audit->log(
                $request,
                (int) $user['id'],
                'auth_session',
                (int) $user['id'],
                'logout',
                [
                    'username' => $user['username'] ?? null,
                    'email' => $user['email'] ?? null,
                    'role_code' => $user['role_code'] ?? null,
                ],
                null
            );
        }

        Response::json([
            'success' => true,
            'message' => 'You have been signed out.',
        ]);
    }

    public function forgotPassword(Request $request): void
    {
        $email = strtolower($request->string('email'));

        if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            throw new ValidationException('A valid email address is required.', [
                'email' => 'Enter a valid email address.',
            ]);
        }

        $user = $this->users->findByEmail($email);

        if ($user !== null && $this->canRequestPasswordReset($user)) {
            $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            $tokenHash = password_hash($otp, PASSWORD_DEFAULT);
            $expiresInMinutes = max(
                5,
                Env::int('AUTH_RESET_OTP_MINUTES', Env::int('AUTH_RESET_TOKEN_MINUTES', 15))
            );
            $expiresAt = (new DateTimeImmutable())
                ->add(new DateInterval('PT' . $expiresInMinutes . 'M'))
                ->format('Y-m-d H:i:s');
            $resetId = $this->passwordResets->create((int) $user['id'], $tokenHash, $expiresAt);
            $this->debugLog('forgot_password.created', [
                'user_id' => (int) $user['id'],
                'email' => $user['email'],
                'reset_id' => $resetId,
                'expires_at' => $expiresAt,
            ]);

            try {
                $this->mail->sendPasswordResetOtp(
                    $user['email'],
                    trim(($user['first_name'] ?? '') . ' ' . ($user['last_name'] ?? '')),
                    $otp,
                    $expiresInMinutes,
                );
            } catch (Throwable $exception) {
                $this->passwordResets->deleteById($resetId);

                throw new HttpException('Unable to send the password reset code at the moment.', 500, [
                    'mail' => 'The password reset email could not be delivered. Please try again later.',
                    'details' => Env::bool('APP_DEBUG', false) ? $exception->getMessage() : null,
                ]);
            }

            $this->debugLog('forgot_password.sent', [
                'user_id' => (int) $user['id'],
                'email' => $user['email'],
                'reset_id' => $resetId,
            ]);

            $this->audit->log(
                $request,
                null,
                'password_reset',
                (int) $user['id'],
                'request_otp',
                null,
                [
                    'email' => $user['email'],
                    'expires_at' => $expiresAt,
                ]
            );
        }

        Response::json([
            'success' => true,
            'message' => 'If an active account matches that email, a one-time passcode has been sent.',
            'data' => [
                'delivery_channel' => 'email',
            ],
        ]);
    }

    public function resetPassword(Request $request): void
    {
        $email = strtolower($request->string('email'));
        $otp = $request->string('otp');
        $password = $request->string('password');
        $passwordConfirmation = $request->string('password_confirmation');
        $maxAttempts = max(3, Env::int('AUTH_RESET_OTP_MAX_ATTEMPTS', 5));

        $errors = [];

        if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            $errors['email'] = 'Enter the account email address.';
        }

        if ($otp === '') {
            $errors['otp'] = 'One-time password is required.';
        } elseif (! preg_match('/^\d{6}$/', $otp)) {
            $errors['otp'] = 'Enter the 6-digit one-time password.';
        }

        foreach ($this->validatePassword($password) as $rule => $message) {
            $errors['password'] = $message;
            break;
        }

        if ($passwordConfirmation === '') {
            $errors['password_confirmation'] = 'Please confirm the new password.';
        } elseif ($password !== $passwordConfirmation) {
            $errors['password_confirmation'] = 'Password confirmation does not match.';
        }

        if ($errors !== []) {
            throw new ValidationException('Please correct the highlighted fields.', $errors);
        }

        $user = $this->users->findByEmail($email);

        if ($user === null || ! $this->canRequestPasswordReset($user)) {
            $this->debugLog('reset_password.user_not_eligible', [
                'email' => $email,
                'user_found' => $user !== null,
                'status' => $user['account_status'] ?? null,
            ]);

            throw new HttpException(
                'The email address or one-time passcode is invalid, or the code has expired.',
                422,
                $this->buildResetErrorPayload('user_not_eligible')
            );
        }

        $resetRecord = $this->passwordResets->findLatestValidForUser((int) $user['id']);

        if ($resetRecord === null || (int) ($resetRecord['attempt_count'] ?? 0) >= $maxAttempts) {
            if ($resetRecord !== null && (int) ($resetRecord['attempt_count'] ?? 0) >= $maxAttempts) {
                $this->passwordResets->markUsed((int) $resetRecord['id']);
            }

            $this->debugLog('reset_password.record_missing_or_locked', [
                'user_id' => (int) $user['id'],
                'email' => $email,
                'reset_record_found' => $resetRecord !== null,
                'attempt_count' => $resetRecord['attempt_count'] ?? null,
                'max_attempts' => $maxAttempts,
                'expires_at' => $resetRecord['expires_at'] ?? null,
                'used_at' => $resetRecord['used_at'] ?? null,
            ]);

            throw new HttpException(
                'The email address or one-time passcode is invalid, or the code has expired.',
                422,
                $this->buildResetErrorPayload('record_missing_or_locked', [
                    'attempt_count' => $resetRecord['attempt_count'] ?? null,
                    'max_attempts' => $maxAttempts,
                    'expires_at' => $resetRecord['expires_at'] ?? null,
                    'used_at' => $resetRecord['used_at'] ?? null,
                ])
            );
        }

        if (! password_verify($otp, (string) $resetRecord['token_hash'])) {
            $this->passwordResets->incrementAttempt((int) $resetRecord['id']);

            if (((int) $resetRecord['attempt_count'] + 1) >= $maxAttempts) {
                $this->passwordResets->markUsed((int) $resetRecord['id']);
            }

            $this->debugLog('reset_password.otp_mismatch', [
                'user_id' => (int) $user['id'],
                'email' => $email,
                'reset_id' => (int) $resetRecord['id'],
                'attempt_count_before' => (int) ($resetRecord['attempt_count'] ?? 0),
                'attempt_count_after' => (int) ($resetRecord['attempt_count'] ?? 0) + 1,
                'max_attempts' => $maxAttempts,
                'expires_at' => $resetRecord['expires_at'] ?? null,
            ]);

            throw new HttpException(
                'The email address or one-time passcode is invalid, or the code has expired.',
                422,
                $this->buildResetErrorPayload('otp_mismatch', [
                    'attempt_count' => (int) ($resetRecord['attempt_count'] ?? 0) + 1,
                    'max_attempts' => $maxAttempts,
                    'expires_at' => $resetRecord['expires_at'] ?? null,
                ])
            );
        }

        $passwordHash = password_hash($password, PASSWORD_DEFAULT);
        $userId = (int) $resetRecord['user_id'];

        $this->users->updatePassword($userId, $passwordHash);
        $this->passwordResets->markUsed((int) $resetRecord['id']);
        $this->rememberTokens->deleteByUserId($userId);
        $this->destroySession();

        $this->audit->log(
            $request,
            null,
            'password_reset',
            $userId,
            'reset_password',
            [
                'email' => $email,
            ],
            [
                'email' => $email,
                'reset_completed' => true,
            ]
        );

        Response::json([
            'success' => true,
            'message' => 'Password updated successfully. You can now sign in.',
        ]);
    }

    public function resolveAuthenticatedUser(Request $request): ?array
    {
        $sessionUserId = $_SESSION[self::SESSION_USER_ID] ?? null;

        if (is_numeric($sessionUserId)) {
            $user = $this->users->findById((int) $sessionUserId);

            if ($user !== null && ($user['account_status'] ?? '') === 'active') {
                return $user;
            }
        }

        $rememberToken = $request->cookie($this->rememberCookieName());

        if ($rememberToken === null || $rememberToken === '') {
            return null;
        }

        $rememberRecord = $this->rememberTokens->findValidByHash(hash('sha256', $rememberToken));

        if ($rememberRecord === null) {
            Response::clearCookie($this->rememberCookieName(), Env::bool('SESSION_SECURE_COOKIE', false));

            return null;
        }

        $this->rememberTokens->touch((int) $rememberRecord['id']);
        $user = $this->users->findById((int) $rememberRecord['user_id']);

        if ($user === null || ($user['account_status'] ?? '') !== 'active') {
            return null;
        }

        $this->establishSession((int) $user['id']);

        return $user;
    }

    private function establishSession(int $userId): void
    {
        session_regenerate_id(true);
        $_SESSION[self::SESSION_USER_ID] = $userId;
    }

    private function destroySession(): void
    {
        $_SESSION = [];

        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
    }

    private function issueRememberToken(int $userId, Request $request): void
    {
        $rawToken = bin2hex(random_bytes(32));
        $expiresAt = (new DateTimeImmutable())
            ->add(new DateInterval('P' . Env::int('AUTH_REMEMBER_DAYS', 30) . 'D'));

        $this->rememberTokens->create(
            $userId,
            hash('sha256', $rawToken),
            $expiresAt->format('Y-m-d H:i:s'),
            $request->header('User-Agent'),
            $_SERVER['REMOTE_ADDR'] ?? null,
        );

        Response::cookie(
            $this->rememberCookieName(),
            $rawToken,
            $expiresAt->getTimestamp(),
            Env::bool('SESSION_SECURE_COOKIE', false),
        );
    }

    private function forgetRememberToken(Request $request): void
    {
        $rawToken = $request->cookie($this->rememberCookieName());

        if ($rawToken !== null && $rawToken !== '') {
            $this->rememberTokens->deleteByHash(hash('sha256', $rawToken));
        }

        Response::clearCookie($this->rememberCookieName(), Env::bool('SESSION_SECURE_COOKIE', false));
    }

    private function rememberCookieName(): string
    {
        return Env::get('AUTH_REMEMBER_COOKIE', 'hl_tts_remember') ?? 'hl_tts_remember';
    }

    private function validatePassword(string $password): array
    {
        $errors = [];

        if (mb_strlen($password) < 8) {
            $errors['length'] = 'Password must be at least 8 characters long.';
        } elseif (! preg_match('/[A-Z]/', $password)) {
            $errors['uppercase'] = 'Password must include at least one uppercase letter.';
        } elseif (! preg_match('/[a-z]/', $password)) {
            $errors['lowercase'] = 'Password must include at least one lowercase letter.';
        } elseif (! preg_match('/[0-9]/', $password)) {
            $errors['number'] = 'Password must include at least one number.';
        }

        return $errors;
    }

    private function buildResetErrorPayload(string $reason, array $extra = []): array
    {
        $payload = [
            'otp' => 'Request a new code and try again.',
        ];

        if (Env::bool('APP_DEBUG', false)) {
            $payload['debug_reason'] = $reason;

            foreach ($extra as $key => $value) {
                $payload['debug_' . $key] = $value;
            }
        }

        return $payload;
    }

    private function debugLog(string $event, array $context = []): void
    {
        if (! Env::bool('APP_DEBUG', false)) {
            return;
        }

        error_log('[auth.debug] ' . $event . ' ' . json_encode($context));
    }

    private function canRequestPasswordReset(?array $user): bool
    {
        if ($user === null) {
            return false;
        }

        $status = strtolower((string) ($user['account_status'] ?? ''));

        return in_array($status, ['active', 'pending'], true);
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
                'code' => $user['role_code'],
                'name' => $user['role_name'],
            ],
            'account_status' => $user['account_status'],
            'organization' => [
                'id' => isset($user['organization_id']) && $user['organization_id'] !== null ? (int) $user['organization_id'] : null,
                'name' => $user['organization_name'] ?? null,
            ],
            'job_title' => [
                'id' => isset($user['job_title_id']) && $user['job_title_id'] !== null ? (int) $user['job_title_id'] : null,
                'name' => $user['job_title_name'] ?? null,
            ],
            'technical_lane' => [
                'id' => isset($user['technical_lane_id']) && $user['technical_lane_id'] !== null ? (int) $user['technical_lane_id'] : null,
                'code' => $user['technical_lane_code'] ?? null,
                'name' => $user['technical_lane_name'] ?? null,
            ],
            'province' => [
                'id' => isset($user['province_id']) && $user['province_id'] !== null ? (int) $user['province_id'] : null,
                'name' => $user['province_name'] ?? null,
            ],
            'district' => [
                'id' => isset($user['district_id']) && $user['district_id'] !== null ? (int) $user['district_id'] : null,
                'name' => $user['district_name'] ?? null,
            ],
            'facility' => [
                'id' => isset($user['facility_id']) && $user['facility_id'] !== null ? (int) $user['facility_id'] : null,
                'name' => $user['facility_name'] ?? null,
            ],
        ];
    }
}
