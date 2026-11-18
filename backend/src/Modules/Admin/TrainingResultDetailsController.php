<?php

declare(strict_types=1);

namespace App\Modules\Admin;

use App\Core\Request;

final class TrainingResultDetailsController
{
    public function __construct(
        private readonly ?TrainingResultsService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? TrainingResultsService::make())->details($request);
    }
}
