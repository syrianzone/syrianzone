<?php

namespace App\Mcp\Tools\Recipes;

use App\Services\Recipes\RecipeAdminService;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use App\Support\RejectionReason;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('reject-recipe')]
#[Title('Reject Recipe')]
#[Description(
    'Reject a submitted recipe with a specific Arabic or clear reason shown to the contributor '
    .'explaining what needs to be fixed.'
)]
#[IsDestructive]
class RejectRecipeTool extends RecipesTool
{
    protected array $permissions = [PermissionCatalogue::RECIPES_APPROVE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'recipe_id' => $schema->integer()
                ->description('Id of the recipe to reject.')
                ->min(1)
                ->required(),

            'reason' => $schema->string()
                ->description('Specific rejection reason shown to the contributor (3 to '.RejectionReason::MAX_LENGTH.' characters).')
                ->min(3)
                ->max(RejectionReason::MAX_LENGTH)
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::adminRejectTool();
    }

    protected function messages(): array
    {
        return RecipeRules::messages();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context): ResponseFactory {
            $recipe = app(RecipeAdminService::class)->rejectById(
                Actor::fromAgent($context),
                (int) $validated['recipe_id'],
                (string) $validated['reason'],
            );

            return Response::structured([
                'id' => $recipe->id,
                'status' => $recipe->status,
                'rejection_reason' => $recipe->rejection_reason,
                'recipe' => app(RecipePresenter::class)->detail($recipe),
            ]);
        });
    }
}
