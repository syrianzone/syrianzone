<?php

namespace App\Providers;

use App\Http\Middleware\FirstPartyAdminTransport;
use App\Models\User;
use App\Support\ApiDocs\AmanReviewBody;
use App\Support\ApiDocs\ArrayKeysRule;
use App\Support\ApiDocs\CallbackResultExtension;
use App\Support\ApiDocs\DocumentedArrayShapeExtension;
use App\Support\ApiDocs\DocumentedStaticArrayShapeExtension;
use App\Support\ApiDocs\EloquentCollectionExtension;
use App\Support\ApiDocs\EnvelopeTypeExtension;
use App\Support\ApiDocs\ErrorCodeInSpec;
use App\Support\ApiDocs\FreeFormJsonToSchema;
use App\Support\ApiDocs\GeoJsonCoordinates;
use App\Support\ApiDocs\IntegerEnumRule;
use App\Support\ApiDocs\JsonMapTypeExtension;
use App\Support\ApiDocs\RefusalToResponse;
use App\Support\ApiDocs\RegexPatternRule;
use App\Support\ApiDocs\RequiredIfRule;
use App\Support\ApiDocs\RequiredWithoutRule;
use Dedoc\Scramble\Scramble;
use Dedoc\Scramble\Support\Generator\InfoObject;
use Dedoc\Scramble\Support\Generator\OpenApi;
use Dedoc\Scramble\Support\Generator\Operation;
use Dedoc\Scramble\Support\Generator\SecurityRequirement;
use Dedoc\Scramble\Support\Generator\SecurityScheme;
use Dedoc\Scramble\Support\Generator\Server;
use Dedoc\Scramble\Support\RouteInfo;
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
 * so it never happens on a production request.
 *
 * Scramble is a dev dependency, and every Docker image (production and
 * staging) installs with --no-dev, so there this provider does nothing at
 * all. On a development machine, /docs/api serves the live reference
 * (Scramble opens it to anyone in the `local` environment, and to
 * superadmins elsewhere). The production guard below is a second line, for
 * an image ever built with dev dependencies.
 */
final class ApiDocumentationServiceProvider extends ServiceProvider
{
    public const TITLE = 'Syrian Zone API';

    public const VERSION = 'v1';

    public const SERVER = 'https://syrian.zone/api';

    /** The security scheme name for a Sanctum Bearer token. */
    public const BEARER = 'bearer';

    /** The security scheme name for the web app's session cookie. */
    public const SESSION = 'session';

    public function boot(): void
    {
        if (! class_exists(Scramble::class)) {
            return;
        }

        Scramble::registerExtensions([EnvelopeTypeExtension::class, CallbackResultExtension::class, EloquentCollectionExtension::class, DocumentedArrayShapeExtension::class, DocumentedStaticArrayShapeExtension::class, JsonMapTypeExtension::class, FreeFormJsonToSchema::class, RefusalToResponse::class]);

        Scramble::configure()
            ->routes(fn (Route $route): bool => str_starts_with($route->uri(), 'api/v1/') && $route->getName() !== null)
            ->withDocumentTransformers(function (OpenApi $openApi): void {
                $openApi->setInfo(
                    InfoObject::make(self::TITLE)
                        ->setVersion(self::VERSION)
                        ->setDescription('The first-party JSON API behind syrian.zone: the web app, mobile clients, MCP agents and admin tools. See docs/reference/api.md for authentication, rate limits and the error contract.'),
                );
                $openApi->servers = [new Server(self::SERVER)];
                $openApi->components->addSecurityScheme(
                    self::BEARER,
                    SecurityScheme::http('bearer')
                        ->as(self::BEARER)
                        ->setDescription('A Sanctum personal access token, sent as `Authorization: Bearer <token>`. The web app authenticates the same routes with its session cookie instead.'),
                );
                $openApi->components->addSecurityScheme(
                    self::SESSION,
                    SecurityScheme::apiKey('cookie', (string) config('session.cookie'))
                        ->as(self::SESSION)
                        ->setDescription('The web app\'s signed-in browser session (with its XSRF-TOKEN cookie echoed as `X-XSRF-TOKEN`). Routes that accept only this refuse every Bearer token.'),
                );
            })
            ->withDocumentTransformers(new ErrorCodeInSpec)
            // Only routes behind auth:sanctum require a token; every other
            // operation stays open (no security requirement), including the
            // ones that read an optional signed-in user.
            ->withRuleTransformers([RequiredWithoutRule::class, RequiredIfRule::class, IntegerEnumRule::class, RegexPatternRule::class, ArrayKeysRule::class])
            ->withOperationTransformers(new GeoJsonCoordinates)
            ->withOperationTransformers(new AmanReviewBody)
            ->withOperationTransformers(function (Operation $operation, RouteInfo $routeInfo): void {
                $middleware = $routeInfo->route->gatherMiddleware();

                // Routes behind agent_tokens or FirstPartyAdminTransport refuse
                // every Bearer token: they are browser-session actions only.
                if (in_array('agent_tokens', $middleware, true)
                    || in_array(FirstPartyAdminTransport::class, $middleware, true)) {
                    $operation->addSecurity(new SecurityRequirement([self::SESSION => []]));

                    return;
                }

                if (in_array('auth:sanctum', $middleware, true)) {
                    $operation->addSecurity(new SecurityRequirement([self::BEARER => []]));
                }
            });

        if ($this->app->environment('production')) {
            Scramble::configure()->expose(false);
            config(['scramble.dev_tools.enabled' => false]);
        }

        Gate::define('viewApiDocs', fn (User $user): bool => $user->isSuperAdmin());
    }
}
