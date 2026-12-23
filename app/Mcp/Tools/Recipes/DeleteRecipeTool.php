<?php

namespace App\Mcp\Tools\Recipes;

use App\Services\Recipes\RecipeAdminService;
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

#[Name('delete-recipe')]
#[Title('Delete Recipe')]
#[Description(
    'Permanently delete a Wasfatna recipe by id. Prefer unpublish-recipe or reject-recipe when '
    .'you want to keep the submission record intact.'
)]
#[IsDestructive]
class DeleteRecipeTool extends RecipesTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::RECIPES_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'recipe_id' => $schema->integer()
                ->min(1)
                ->description('Numeric id of the recipe to delete permanently.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::recipeRef();
    }

    protected function messages(): array
    {
        return RecipeRules::messages();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($validated, $actor): ResponseFactory {
            app(RecipeAdminService::class)->deleteById($actor, (int) $validated['recipe_id']);

            return Response::structured([
                'deleted' => true,
                'recipe_id' => (int) $validated['recipe_id'],
            ]);
        });
    }
}
