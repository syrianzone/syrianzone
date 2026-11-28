<?php

namespace App\Providers;

use App\Models\User;
use Dedoc\Scramble\Scramble;
use Dedoc\Scramble\Support\Generator\InfoObject;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Server;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

/**
 * The OpenAPI contract, generated from the code by Scramble.
 *
 * The spec covers the canonical API only: named routes under /api/v1. The
 * legacy aliases (unnamed twins, /api/* without a version) are deprecated and
 * stay out of the contract.
 *
 * The committed copy lives at docs/reference/openapi.json and is regenerated
 * by tests/Feature/Tooling/OpenApiSpecTest.php, which also fails the gate when
 * it is stale. Generation analyses every controller (about 200 MB, seconds),
 * so production never generates it on a request: the docs routes are not
 * registered there. Locally and on staging, /docs/api serves the live UI to
 * superadmins (Scramble allows any visitor in the `local` environment).
 *
 * Scramble is a dev dependency: the production image installs with --no-dev,
 * so there this provider does nothing at all.
 */
final class ApiDocumentationServiceProvider extends ServiceProvider
{
    public const TITLE = 'Syrian Zone API';

    public const VERSION = 'v1';

    public const SERVER = 'https://syrian.zone/api';

    public function boot(): void
    {
        if (! class_exists(Scramble::class)) {
            return;
        }

        Scramble::configure()
            ->routes(fn (Route $route): bool => str_starts_with($route->uri(), 'api/v1/') && $route->getName() !== null)
            ->withDocumentTransformers(function (OpenApi $openApi): void {
                $openApi->setInfo(
                    InfoObject::make(self::TITLE)
                        ->setVersion(self::VERSION)
                        ->setDescription('The first-party JSON API behind syrian.zone: the web app, mobile clients, MCP agents and admin tools. See docs/reference/api.md for authentication, rate limits and the error contract.'),
                );
                $openApi->servers = [new Server(self::SERVER)];
            });

        if ($this->app->environment('production')) {
            Scramble::configure()->expose(false);
            config(['scramble.dev_tools.enabled' => false]);
        }

        Gate::define('viewApiDocs', fn (User $user): bool => $user->isSuperAdmin());
    }
}
