<?php

namespace App\Mcp\Tools\Recipes;

use App\Services\Recipes\RecipeAdminService;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRules;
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

#[Name('unpublish-recipe')]
#[Title('Unpublish Recipe')]
#[Description(
    'Take an approved recipe off the public /recipes catalog without deleting it. '
    .'It can be re-published later with approve-recipe.'
)]
#[IsDestructive]
#[IsIdempotent]
class UnpublishRecipeTool extends RecipesTool
{
    protected array $permissions = [PermissionCatalogue::RECIPES_APPROVE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'recipe_id' => $schema->integer()
                ->description('Id of the recipe to unpublish.')
                ->min(1)
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::recipeRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context): ResponseFactory {
            $recipe = app(RecipeAdminService::class)->unpublishById(
                Actor::fromAgent($context),
                (int) $validated['recipe_id'],
            );

            return Response::structured([
                'id' => $recipe->id,
                'status' => $recipe->status,
                'recipe' => app(RecipePresenter::class)->detail($recipe),
            ]);
        });
    }
}
