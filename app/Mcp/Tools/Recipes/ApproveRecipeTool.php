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

#[Name('approve-recipe')]
#[Title('Approve Recipe')]
#[Description(
    'Approve and publish a recipe by id (or clear needs_reapproval after reviewing a contributor edit), '
    .'making it live on /recipes.'
)]
#[IsDestructive]
#[IsIdempotent]
class ApproveRecipeTool extends RecipesTool
{
    protected array $permissions = [PermissionCatalogue::RECIPES_APPROVE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'recipe_id' => $schema->integer()
                ->description('Id of the recipe to approve and publish.')
                ->min(1)
                ->required(),

            'expected_updated_at' => $schema->string()
                ->description('Optional ISO-8601 updated_at timestamp of the version reviewed; returns 409 conflict if the recipe was edited more recently.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::adminApproveTool();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context): ResponseFactory {
            $recipe = app(RecipeAdminService::class)->approveById(
                Actor::fromAgent($context),
                (int) $validated['recipe_id'],
                isset($validated['expected_updated_at']) ? (string) $validated['expected_updated_at'] : null,
            );

            return Response::structured([
                'id' => $recipe->id,
                'status' => $recipe->status,
                'approved_at' => $recipe->approved_at?->toIso8601String(),
                'recipe' => app(RecipePresenter::class)->detail($recipe),
            ]);
        });
    }
}
