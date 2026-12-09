<?php

namespace App\Mcp\Tools\Recipes;

use App\Services\Recipes\RecipeListRules;
use App\Services\Recipes\RecipeListService;
use App\Services\Recipes\RecipePresenter;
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

#[Name('moderate-recipe-list')]
#[Title('Moderate Recipe List')]
#[Description(
    'Approve or reject a user-submitted recipe list for public listing. '
    .'Default favorites lists cannot be approved for public listing.'
)]
#[IsDestructive]
class ModerateRecipeListTool extends RecipesTool
{
    protected array $permissions = [PermissionCatalogue::RECIPES_APPROVE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'list_id' => $schema->integer()
                ->description('Id of the recipe list to moderate.')
                ->min(1)
                ->required(),

            'action' => $schema->string()
                ->enum(['approve', 'reject'])
                ->description('Moderation action: approve (publish publicly) or reject (keep private).')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeListRules::adminModerateTool();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($validated, $actor): ResponseFactory {
            $service = app(RecipeListService::class);
            $list = $service->findForAdmin($actor, (int) $validated['list_id']);
            $updated = $validated['action'] === 'approve'
                ? $service->adminApprove($actor, $list)
                : $service->adminReject($actor, $list);

            return Response::structured([
                'list' => app(RecipePresenter::class)->recipeList($updated),
            ]);
        });
    }
}
