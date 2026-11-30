<?php

namespace App\Mcp\Tools\Transit;

use App\Services\Transit\TransitAdminService;
use App\Services\Transit\TransitPresenter;
use App\Services\Transit\TransitRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

/**
 * The fields a transit route exposes to an agent.
 *
 * `city_id` is deliberately absent: moving a governorate is its own tool,
 * because it carries stop and cache consequences the caller should opt into
 * explicitly rather than as one field among many. `status` is absent for the
 * same reason — it has its own tool with its own history entry.
 */
final class RouteFields
{
    /**
     * @var array<int, string>
     */
    public const EDITABLE = [
        'name_ar', 'name_en', 'color_index', 'price_new', 'price_old',
    ];
}

#[Name('update-transit-route')]
#[Title('Update Transit Route')]
#[Description(
    'Edit a transit route by hand. Every argument is optional and only what you pass is changed; pass an '
    .'explicit null to clear an optional field. This does not change the publication status — use '
    .'set-transit-route-status — and does not move the route between governorates. Route geometry and stops '
    .'are not editable here; they change through draft approval.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdateTransitRouteTool extends TransitTool
{
    protected array $permissions = [PermissionCatalogue::TRANSIT_EDIT_ROUTES];

    public function schema(JsonSchema $schema): array
    {
        return [
            'route_id' => $schema->string()
                ->description('Id of the route to update. Get it from list-transit-routes.')
                ->required(),

            'name_ar' => $schema->string()
                ->description('New Arabic name. A route always keeps an Arabic name, so it cannot be cleared.'),

            'name_en' => $schema->string()
                ->description('New English name. Pass null to clear it.'),

            'color_index' => $schema->integer()
                ->description('New colour index, matching the palette used on the map.')
                ->min(0)
                ->max(TransitRules::colorIndexMax()),

            'price_new' => $schema->integer()
                ->description('Current fare. Pass null to clear it.'),

            'price_old' => $schema->integer()
                ->description('Previous fare, shown struck through when it differs. Pass null to clear it.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return TransitRules::routeChanges();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($validated, $actor) {
            $service = app(TransitAdminService::class);
            $route = $service->findRoute($validated['route_id']);

            // The validated input carries only the keys that were passed: an
            // explicit null is an instruction to clear the column, and a
            // wholly-absent key leaves it alone.
            $data = array_intersect_key($validated, array_flip(RouteFields::EDITABLE));

            $updated = $service->updateRoute($actor, $route, $data);

            return Response::structured([
                'updated' => true,
                'changed_fields' => array_keys($data),
                'route' => app(TransitPresenter::class)->route($updated->fresh()),
            ]);
        });
    }
}
