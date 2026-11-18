<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class TrainingCompletionController
{
    public function __construct(
        private readonly ?TrainingCompletionService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? TrainingCompletionService::make())->list($request);
    }
}
