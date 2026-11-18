<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class CreateFacilityController
{
    public function __construct(
        private readonly ?FacilityAdminService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? FacilityAdminService::make())->create($request);
    }
}
