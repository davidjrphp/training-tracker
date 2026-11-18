<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class SiteTrainersController
{
    public function __construct(
        private readonly ?SiteTrainersService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? SiteTrainersService::make())->list($request);
    }
}
