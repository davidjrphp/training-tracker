<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

use App\Core\App;
use App\Core\Request;
use App\Support\Database;

$app = new App();
$request = Request::fromGlobals();
Database::setBasePath(dirname(__DIR__));

require dirname(__DIR__) . '/routes/api.php';

$app->run($request);
