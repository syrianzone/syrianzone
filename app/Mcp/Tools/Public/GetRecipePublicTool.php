<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Recipes\RecipeDirectory;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('get-recipe')]
#[Title('Get Published Recipe')]
#[Description(
    'Retrieve the full details of a published Syrian recipe by its slug, including grouped ingredients, '
    .'preparation steps, cooking times, difficulty, city, tags, and attribution.'
)]
#[IsReadOnly]
#[IsIdempotent]
class GetRecipePublicTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Slug of the published recipe to retrieve.')
                ->max(255)
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::publicSlug();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $slug = trim((string) $validated['slug']);

        $recipe = app(RecipeDirectory::class)->findPublishedBySlug($slug);
        if ($recipe === null) {
            return Response::error("Recipe '{$slug}' was not found.");
        }

        return Response::structured(app(RecipePresenter::class)->detail($recipe));
    }
}
