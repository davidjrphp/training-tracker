<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\Request;

final class ResetPasswordController
{
    public function __construct(
        private readonly ?AuthService $authService = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->authService ?? AuthService::make())->resetPassword($request);
    }
}
