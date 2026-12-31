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

#[Name('save-recipe-tag')]
#[Title('Save Recipe Tag')]
#[Description(
    'Create or update a Wasfatna recipe tag. Omit tag_id to create a new tag (name required); '
    .'pass tag_id to update an existing tag.'
)]
#[IsDestructive]
class SaveRecipeTagTool extends RecipesTool
{
    protected array $permissions = [PermissionCatalogue::RECIPES_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'tag_id' => $schema->integer()
                ->min(1)
                ->description('Optional numeric id of an existing recipe tag to update. Omit to create a new tag.'),

            'name' => $schema->string()
                ->description('Tag display name (required when creating).'),

            'slug' => $schema->string()
                ->description('Optional URL slug (auto-generated from name when creating if omitted).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return RecipeRules::saveTagTool();
    }

    protected function messages(): array
    {
        return RecipeRules::messages();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);
        $tagId = isset($validated['tag_id']) ? (int) $validated['tag_id'] : null;
        $data = Arr::except($validated, ['tag_id']);

        return $this->attempt(function () use ($actor, $tagId, $data): ResponseFactory {
            $tag = app(RecipeAdminService::class)->saveTagById($actor, $tagId, $data);

            return Response::structured([
                $tagId !== null ? 'updated' : 'created' => true,
                'tag' => [
                    'id' => $tag->id,
                    'name' => $tag->name,
                    'slug' => $tag->slug,
                    'recipes_count' => (int) ($tag->recipes_count ?? 0),
                ],
            ]);
        });
    }
}
