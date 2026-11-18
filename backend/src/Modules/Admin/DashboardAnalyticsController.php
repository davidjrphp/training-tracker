<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class DashboardAnalyticsController
{
    public function __construct(
        private readonly ?DashboardAnalyticsService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? DashboardAnalyticsService::make())->stats($request);
    }
}
