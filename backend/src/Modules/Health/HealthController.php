<?php

declare(strict_types=1);

namespace App\Modules\Health;

use App\Core\Response;

final class HealthController
{
    public function __invoke(): void
    {
        Response::json([
            'success' => true,
            'message' => 'Healthy Learners TTS API is reachable.',
        ]);
    }
}
