<?php

declare(strict_types=1);

namespace App\Modules\PublicTraining;

use App\Core\Request;

final class PublicTrainingAssessmentSubmitController
{
    public function __construct(
        private readonly ?PublicTrainingService $service = null,
    ) {
    }

    public function __invoke(Request $request): void
    {
        ($this->service ?? PublicTrainingService::make())->submitAssessment($request);
    }
}
