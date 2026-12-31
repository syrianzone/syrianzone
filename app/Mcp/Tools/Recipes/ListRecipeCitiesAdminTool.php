<?php

namespace App\Mcp\Tools\Recipes;

use App\Models\RecipeCity;
use App\Services\Recipes\RecipeAdminService;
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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-recipe-cities-admin')]
#[Title('List Recipe Cities (Admin)')]
#[Description('List all Wasfatna recipe cities/regions with their slugs, governorate links, descriptions, and recipe counts.')]
#[IsReadOnly]
#[IsIdempotent]
class ListRecipeCitiesAdminTool extends RecipesTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::RECIPES_REVIEW];

    public function schema(JsonSchema $schema): array
    {
        return [
            'limit' => $this->limitField($schema, 'cities'),
            'offset' => $this->offsetField($schema, 'cities'),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $this->validated($request);
        $cities = app(RecipeAdminService::class)
            ->listCities(Actor::fromAgent($context))
            ->map(fn (RecipeCity $c): array => [
                'id' => $c->id,
                'name' => $c->name,
                'slug' => $c->slug,
                'governorate_id' => $c->governorate_id,
                'description' => $c->description,
                'recipes_count' => (int) ($c->recipes_count ?? 0),
            ])
            ->values()
            ->all();

        [$sliced, $total, $truncated] = $this->sliceBounded($cities, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'cities' => $sliced,
        ]);
    }
}
