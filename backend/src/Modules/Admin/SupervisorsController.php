<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class SupervisorsController
{
    public function __invoke(Request $request): void
    {
        ManagedUsersService::make()->list($request, 'supervisor', 'Supervisors loaded successfully.');
    }
}
