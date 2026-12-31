<?php

namespace App\Mcp\Tools\Recipes;

use App\Services\Recipes\RecipeAdminService;
use App\Services\Recipes\RecipeRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Support\Arr;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('save-recipe-city')]
#[Title('Save Recipe City')]
#[Description(
    'Create or update a Wasfatna recipe city/region. Omit city_id to create a new city (name required); '
    .'pass city_id to update an existing city.'
)]
#[IsDestructive]
class SaveRecipeCityTool extends RecipesTool
{
    protected array $permissions = [PermissionCatalogue::RECIPES_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'city_id' => $schema->integer()
                ->min(1)
                ->description('Optional numeric id of an existing recipe city to update. Omit to create a new city.'),

            'name' => $schema->string()
                ->description('City/region display name (required when creating).'),

            'slug' => $schema->string()
                ->description('Optional URL slug (auto-generated from name when creating if omitted).'),

            'governorate_id' => $schema->string()
                ->description('Optional canonical Syrian governorate id.'),

            'description' => $schema->string()
                ->description('Optional culinary description for this city/region.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::saveCityTool();
    }

    protected function messages(): array
    {
        return RecipeRules::messages();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);
        $cityId = isset($validated['city_id']) ? (int) $validated['city_id'] : null;
        $data = Arr::except($validated, ['city_id']);

        return $this->attempt(function () use ($actor, $cityId, $data): ResponseFactory {
            $city = app(RecipeAdminService::class)->saveCityById($actor, $cityId, $data);

            return Response::structured([
                $cityId !== null ? 'updated' : 'created' => true,
                'city' => [
                    'id' => $city->id,
                    'name' => $city->name,
                    'slug' => $city->slug,
                    'governorate_id' => $city->governorate_id,
                    'description' => $city->description,
                    'recipes_count' => (int) ($city->recipes_count ?? 0),
                ],
            ]);
        });
    }
}
