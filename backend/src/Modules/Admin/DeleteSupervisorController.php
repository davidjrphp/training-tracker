<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class DeleteSupervisorController
{
    public function __invoke(Request $request): void
    {
        ManagedUsersService::make()->delete($request, 'supervisor', 'Supervisor');
    }
}
