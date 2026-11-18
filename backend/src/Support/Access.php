<?php

declare(strict_types=1);

namespace App\Support;

use App\Core\HttpException;
use App\Core\Request;
use App\Modules\Auth\AuthService;

/**
 * Role-based access control for staff endpoints (SRS section 2).
 *
 *  admin       - System Administrator
 *  coordinator - Training Coordinator / M&E Officer
 *  trainer     - Trainer / Facilitator (scoped to assigned cohorts)
 *
 * Legacy SCHISS roles are mapped onto the closest Healthy Learners persona so existing
 * accounts keep working: supervisor/program_manager -> coordinator. itsm has no access.
 */
final class Access
{
    public const ADMIN = 'admin';
    public const COORDINATOR = 'coordinator';
    public const TRAINER = 'trainer';

    public const MANAGERS = [self::ADMIN, self::COORDINATOR];
    public const STAFF = [self::ADMIN, self::COORDINATOR, self::TRAINER];

    private const LEGACY_ROLE_MAP = [
        'supervisor' => self::COORDINATOR,
        'program_manager' => self::COORDINATOR,
    ];

    public function __construct(
        private readonly AuthService $auth,
    ) {
    }

    public static function make(): self
    {
        return new self(AuthService::make());
    }

    /**
     * Returns the authenticated user with an added 'persona' key, or throws 401/403.
     *
     * @param list<string> $personas
     */
    public function require(Request $request, array $personas = self::STAFF): array
    {
        $user = $this->auth->resolveAuthenticatedUser($request);

        if ($user === null) {
            throw new HttpException('Your session has expired. Please sign in again.', 401);
        }

        $persona = self::personaFor((string) ($user['role_code'] ?? ''));

        if ($persona === null || ! in_array($persona, $personas, true)) {
            throw new HttpException('You do not have permission to perform this action.', 403);
        }

        $user['persona'] = $persona;

        return $user;
    }

    public static function personaFor(string $roleCode): ?string
    {
        if (in_array($roleCode, self::STAFF, true)) {
            return $roleCode;
        }

        return self::LEGACY_ROLE_MAP[$roleCode] ?? null;
    }

    public static function isManager(array $user): bool
    {
        return in_array($user['persona'] ?? null, self::MANAGERS, true);
    }
}
