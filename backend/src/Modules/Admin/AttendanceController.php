<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class AttendanceController
{
    public function __construct(
        private readonly ?AttendanceService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? AttendanceService::make())->list($request);
    }
}
