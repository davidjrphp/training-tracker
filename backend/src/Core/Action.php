<?php

declare(strict_types=1);

namespace App\Core;

/**
 * Lazily binds a route to one method on a service.
 *
 * Equivalent to a single-action controller (the pattern used across Modules/Auth and
 * Modules/Admin) without needing a one-line class per endpoint:
 *
 *     $app->get('/api/v1/cohorts', Action::to(CohortService::class, 'list'));
 *
 * The service is only constructed (via its static make()) when the route is matched,
 * so registering many routes never opens a database connection.
 */
final class Action
{
    /**
     * @param class-string $serviceClass
     */
    private function __construct(
        private readonly string $serviceClass,
        private readonly string $method,
    ) {
    }

    /**
     * @param class-string $serviceClass
     */
    public static function to(string $serviceClass, string $method): self
    {
        return new self($serviceClass, $method);
    }

    public function __invoke(Request $request): void
    {
        $service = $this->serviceClass::make();
        $service->{$this->method}($request);
    }
}
