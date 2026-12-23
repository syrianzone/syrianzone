<?php

namespace App\Mcp\Tools\Recipes;

use App\Services\Recipes\RecipeReportService;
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

#[Name('delete-recipe-report')]
#[Title('Delete Recipe Report')]
#[Description(
    'Permanently delete a recipe or recipe-list visitor report by id. Prefer resolve-recipe-report '
    .'(fixed or rejected) to preserve the moderation audit trail.'
)]
#[IsDestructive]
class DeleteRecipeReportTool extends RecipesTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::RECIPES_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'report_id' => $schema->integer()
                ->min(1)
                ->description('Numeric id of the recipe report to delete permanently.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::reportRef();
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
            app(RecipeReportService::class)->adminDeleteById($actor, (int) $validated['report_id']);

            return Response::structured([
                'deleted' => true,
                'report_id' => (int) $validated['report_id'],
            ]);
        });
    }
}
