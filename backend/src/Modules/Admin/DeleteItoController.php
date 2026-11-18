<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class DeleteItoController
{
    public function __invoke(Request $request): void
    {
        ManagedUsersService::make()->delete($request, 'itsm', 'ITO');
    }
}
