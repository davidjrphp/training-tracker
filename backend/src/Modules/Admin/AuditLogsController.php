<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class AuditLogsController
{
    public function __construct(
        private readonly ?AuditLogService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? AuditLogService::make())->list($request);
    }
}
