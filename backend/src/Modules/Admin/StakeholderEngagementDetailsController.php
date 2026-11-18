<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class StakeholderEngagementDetailsController
{
    public function __construct(
        private readonly ?StakeholderEngagementService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? StakeholderEngagementService::make())->details($request);
    }
}
