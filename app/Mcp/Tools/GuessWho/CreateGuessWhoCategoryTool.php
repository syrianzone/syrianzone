<?php

namespace App\Mcp\Tools\GuessWho;

use App\Mcp\Tools\AuditedTool;
use App\Services\GuessWho\GuessWhoEditor;
use App\Services\GuessWho\GuessWhoRules;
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

#[Name('create-guesswho-category')]
#[Title('Create Guess Who Category')]
#[Description('Create a new category for the Guess Who game (مَنْ هُوَ؟) with Arabic/English names and a unique slug.')]
#[IsDestructive]
class CreateGuessWhoCategoryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::GUESSWHO_MANAGE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'name_ar' => $schema->string()
                ->description('Arabic display name of the category.')
                ->required(),

            'name_en' => $schema->string()
                ->description('English display name of the category.')
                ->required(),

            'slug' => $schema->string()
                ->description('Unique URL slug (alphanumeric, dashes, underscores).')
                ->required(),

            'is_active' => $schema->boolean()
                ->description('Whether this category is active for players (default true).')
                ->default(true),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GuessWhoRules::category();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $category = app(GuessWhoEditor::class)->createCategory(Actor::fromAgent($context), $validated);

        return Response::structured([
            'created' => true,
            'category' => [
                'id' => $category->id,
                'name_ar' => $category->name_ar,
                'name_en' => $category->name_en,
                'slug' => $category->slug,
                'is_active' => (bool) $category->is_active,
            ],
        ]);
    }
}
