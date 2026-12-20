<?php

namespace App\Mcp\Tools\Recipes;

use App\Models\RecipeTag;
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

#[Name('list-recipe-tags-admin')]
#[Title('List Recipe Tags (Admin)')]
#[Description('List all Wasfatna recipe tags with their slugs and recipe counts.')]
#[IsReadOnly]
#[IsIdempotent]
class ListRecipeTagsAdminTool extends RecipesTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::RECIPES_REVIEW];

    public function schema(JsonSchema $schema): array
    {
        return [
            'limit' => $this->limitField($schema, 'tags'),
            'offset' => $this->offsetField($schema, 'tags'),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $this->validated($request);
        $tags = app(RecipeAdminService::class)
            ->listTags(Actor::fromAgent($context))
            ->map(fn (RecipeTag $t): array => [
                'id' => $t->id,
                'name' => $t->name,
                'slug' => $t->slug,
                'recipes_count' => (int) ($t->recipes_count ?? 0),
            ])
            ->values()
            ->all();

        [$sliced, $total, $truncated] = $this->sliceBounded($tags, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'tags' => $sliced,
        ]);
    }
}
