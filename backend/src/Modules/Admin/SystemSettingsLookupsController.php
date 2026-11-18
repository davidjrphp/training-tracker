<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class SystemSettingsLookupsController
{
    public function __construct(
        private readonly ?SystemSettingsService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? SystemSettingsService::make())->systemLookups($request);
    }
}
