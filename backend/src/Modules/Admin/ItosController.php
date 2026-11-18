<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class ItosController
{
    public function __invoke(Request $request): void
    {
        ManagedUsersService::make()->list($request, 'itsm', 'ITOs loaded successfully.');
    }
}
