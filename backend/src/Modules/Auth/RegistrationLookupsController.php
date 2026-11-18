<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\Request;

final class RegistrationLookupsController
{
    public function __construct(
        private readonly ?RegistrationLookupService $lookupService = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->lookupService ?? RegistrationLookupService::make())->registrationLookups();
    }
}
