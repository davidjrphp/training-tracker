<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class DeploymentLookupsController
{
    public function __construct(
        private readonly ?DeploymentService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? DeploymentService::make())->lookups($request);
    }
}
