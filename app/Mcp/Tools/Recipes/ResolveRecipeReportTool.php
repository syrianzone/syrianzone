<?php

namespace App\Mcp\Tools\Recipes;

use App\Models\RecipeReport;
use App\Services\Recipes\RecipePresenter;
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

#[Name('resolve-recipe-report')]
#[Title('Resolve Recipe Report')]
#[Description(
    'Update a recipe or recipe-list report status (pending, fixed, or rejected), with an optional '
    .'internal admin_note and public admin_reply visible to the reporter.'
)]
#[IsDestructive]
class ResolveRecipeReportTool extends RecipesTool
{
    protected array $permissions = [PermissionCatalogue::RECIPES_APPROVE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'report_id' => $schema->integer()
                ->description('Id of the recipe report to update.')
                ->min(1)
                ->required(),

            'status' => $schema->string()
                ->enum(RecipeReport::STATUSES)
                ->description('New status for the report: pending, fixed, or rejected.')
                ->required(),

            'admin_note' => $schema->string()
                ->description('Optional internal staff note (max 2000 characters).')
                ->max(2000),

            'admin_reply' => $schema->string()
                ->description('Optional public reply shown to the reporter (max 2000 characters).')
                ->max(2000),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::adminResolveReportTool();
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
            $reports = app(RecipeReportService::class);
            $report = $reports->findForAdmin($actor, (int) $validated['report_id']);
            $updated = $reports->adminUpdate($actor, $report, $validated);

            return Response::structured([
                'report' => app(RecipePresenter::class)->report($updated, includeAdminNote: true),
            ]);
        });
    }
}
