<?php

declare(strict_types=1);

namespace App\Modules\Auth;

use App\Core\Request;

final class UpdateProfileController
{
    public function __construct(
        private readonly ?ProfileService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? ProfileService::make())->update($request);
    }
}
