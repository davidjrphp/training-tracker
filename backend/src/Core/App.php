<?php

declare(strict_types=1);

namespace App\Core;

use Throwable;

final class App
{
    /**
     * @var array<string, callable>
     */
    private array $routes = [];

    public function get(string $path, callable $handler): void
    {
        $this->routes['GET ' . $path] = $handler;
    }

    public function post(string $path, callable $handler): void
    {
        $this->routes['POST ' . $path] = $handler;
    }

    public function run(Request $request): void
    {
        if ($request->method() === 'OPTIONS') {
            Response::json(['success' => true, 'message' => 'OK']);

            return;
        }

        $routeKey = $request->method() . ' ' . $request->path();

        if (! isset($this->routes[$routeKey])) {
            Response::json([
                'success' => false,
                'message' => 'Route not found.',
            ], 404);

            return;
        }

        try {
            ($this->routes[$routeKey])($request);
        } catch (ValidationException $exception) {
            Response::json([
                'success' => false,
                'message' => $exception->getMessage(),
                'errors' => $exception->errors(),
            ], $exception->statusCode());
        } catch (HttpException $exception) {
            Response::json([
                'success' => false,
                'message' => $exception->getMessage(),
                'errors' => $exception->errors(),
            ], $exception->statusCode());
        } catch (Throwable $exception) {
            Response::json([
                'success' => false,
                'message' => 'An unexpected server error occurred.',
                'errors' => [
                    'exception' => $exception->getMessage(),
                ],
            ], 500);
        }
    }
}
