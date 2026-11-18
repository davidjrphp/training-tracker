<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class SearchFacilityController
{
    public function __construct(
        private readonly ?SearchService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? SearchService::make())->listByFacility($request);
    }
}
