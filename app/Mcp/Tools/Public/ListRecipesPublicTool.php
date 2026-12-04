<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Models\Recipe;
use App\Services\Recipes\RecipeDirectory;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Pagination\PaginationState;
use Illuminate\Pagination\Paginator;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-recipes')]
#[Title('List Published Syrian Recipes')]
#[Description(
    'Browse approved Syrian recipes from Wasfatna (/recipes) with optional search text, city slug, '
    .'tag slug, difficulty, ingredient, sort order, and pagination.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListRecipesPublicTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'q' => $schema->string()
                ->description('Optional Arabic or English search text across recipe name, description, ingredients, city, or tags.')
                ->max(120),

            'city' => $schema->string()
                ->description('Optional Syrian city/region slug filter (e.g. damascus, aleppo).')
                ->max(120),

            'tag' => $schema->string()
                ->description('Optional tag slug filter.')
                ->max(120),

            'difficulty' => $schema->string()
                ->enum(Recipe::DIFFICULTIES)
                ->description('Optional Arabic difficulty level filter.'),

            'ingredient' => $schema->string()
                ->description('Optional ingredient name or id filter.')
                ->max(120),

            'sort' => $schema->string()
                ->enum(['latest', 'oldest', 'name'])
                ->description('Sort order: latest (default), oldest, or name.')
                ->default('latest'),

            'page' => $schema->integer()
                ->description('Page number, starting at 1.')
                ->min(1)
                ->default(1),

            'per_page' => $schema->integer()
                ->description('Recipes per page (1-48, default 12).')
                ->min(1)
                ->max(48)
                ->default(12),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::publicIndex();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $pageNum = (int) ($validated['page'] ?? 1);
        $perPage = (int) ($validated['per_page'] ?? 12);

        Paginator::currentPageResolver(fn (): int => $pageNum);

        try {
            $page = app(RecipeDirectory::class)->browse($validated, $perPage);
        } finally {
            PaginationState::resolveUsing(app());
        }

        $presenter = app(RecipePresenter::class);

        return Response::structured([
            'current_page' => $page->currentPage(),
            'last_page' => $page->lastPage(),
            'per_page' => $page->perPage(),
            'total' => $page->total(),
            'recipes' => $page->getCollection()
                ->map(fn (Recipe $recipe): array => $presenter->summary($recipe))
                ->values()
                ->all(),
        ]);
    }
}
