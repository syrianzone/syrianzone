<?php

namespace App\Mcp\Tools\GuessWho;

use App\Mcp\Tools\AuditedTool;
use App\Services\GuessWho\GuessWhoEditor;
use App\Services\GuessWho\GuessWhoRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Arr;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('update-guesswho-category')]
#[Title('Update Guess Who Category')]
#[Description('Update a Guess Who category\'s Arabic/English names, slug, or active status. Send only the fields you want to change.')]
#[IsDestructive]
#[IsIdempotent]
class UpdateGuessWhoCategoryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::GUESSWHO_MANAGE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->min(1)
                ->description('Numeric id of the category to update.')
                ->required(),

            'name_ar' => $schema->string()
                ->description('Updated Arabic display name.'),

            'name_en' => $schema->string()
                ->description('Updated English display name.'),

            'slug' => $schema->string()
                ->description('Updated unique URL slug.'),

            'is_active' => $schema->boolean()
                ->description('True to activate the category, false to hide it.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GuessWhoRules::agentCategoryChanges($request->get('id'));
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $editor = app(GuessWhoEditor::class);

        try {
            $category = $editor->findCategoryOrFail((int) $validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error("No Guess Who category exists with id {$validated['id']}.");
        }

        $changes = Arr::except($validated, ['id']);
        if ($changes === []) {
            return Response::error('No fields to update were provided.');
        }

        $updated = $editor->updateCategory(Actor::fromAgent($context), $category, [
            'name_ar' => $changes['name_ar'] ?? $category->name_ar,
            'name_en' => $changes['name_en'] ?? $category->name_en,
            'slug' => $changes['slug'] ?? $category->slug,
            'is_active' => array_key_exists('is_active', $changes) ? (bool) $changes['is_active'] : (bool) $category->is_active,
        ]);

        return Response::structured([
            'updated' => true,
            'category' => [
                'id' => $updated->id,
                'name_ar' => $updated->name_ar,
                'name_en' => $updated->name_en,
                'slug' => $updated->slug,
                'is_active' => (bool) $updated->is_active,
            ],
        ]);
    }
}
