<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\Request;

final class RegisterController
{
    public function __construct(
        private readonly ?RegistrationService $registrationService = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->registrationService ?? RegistrationService::make())->register($request);
    }
}
