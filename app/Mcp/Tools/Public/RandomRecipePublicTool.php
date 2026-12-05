<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Models\Recipe;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRandomizerService;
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

#[Name('random-recipe')]
#[Title('Pick Random Published Recipe')]
#[Description(
    'Pick a random published Syrian recipe ("شو نطبخ اليوم؟") matching optional city, tags, difficulty, '
    .'included/excluded ingredients, and excluded recipe ids.'
)]
#[IsReadOnly]
#[IsIdempotent]
class RandomRecipePublicTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'city' => $schema->string()
                ->description('Optional Syrian city/region slug filter.')
                ->max(120),

            'tag_ids' => $schema->array()
                ->description('Optional tag ids to restrict the random pool.')
                ->items($schema->integer())
                ->max(30),

            'difficulty' => $schema->string()
                ->enum(Recipe::DIFFICULTIES)
                ->description('Optional Arabic difficulty level filter.'),

            'include_ingredients' => $schema->array()
                ->description('Optional ingredient names or ids that must appear in the recipe.')
                ->items($schema->string()->max(120))
                ->max(30),

            'exclude_ingredients' => $schema->array()
                ->description('Optional ingredient names or ids to exclude from the recipe.')
                ->items($schema->string()->max(120))
                ->max(30),

            'exclude_recipe_ids' => $schema->array()
                ->description('Optional recipe ids already seen so they are not picked again.')
                ->items($schema->integer()->min(1))
                ->max(200),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::randomizer();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $picked = app(RecipeRandomizerService::class)->pick($this->validated($request));
        $presenter = app(RecipePresenter::class);

        return Response::structured([
            'pool_count' => $picked['pool_count'],
            'recipe' => $picked['recipe'] !== null ? $presenter->detail($picked['recipe']) : null,
        ]);
    }
}
