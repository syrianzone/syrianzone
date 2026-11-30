<?php

namespace App\Mcp\Tools\GuessWho;

use App\Mcp\Tools\AuditedTool;
use App\Services\GuessWho\GuessWhoCharacterPresenter;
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

#[Name('update-guesswho-character')]
#[Title('Update Guess Who Character')]
#[Description(
    'Update an existing Guess Who character by id. Only the fields you pass are modified; '
    .'call list-guesswho-characters first to inspect valid ids.'
)]
#[IsDestructive]
class UpdateGuessWhoCharacterTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::GUESSWHO_MANAGE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the character to update.')
                ->min(1)
                ->required(),

            'category_id' => $schema->integer()
                ->description('Optional new category id (from list-guesswho-categories).')
                ->min(1),

            'name_ar' => $schema->string()
                ->description('Optional new Arabic character name.'),

            'name_en' => $schema->string()
                ->description('Optional new English character name.'),

            'image_path' => $schema->string()
                ->description('Optional new relative storage path or image URL.'),

            'attributes' => $schema->object()
                ->description('Optional replacement attribute map.'),

            'is_active' => $schema->boolean()
                ->description('Optional active toggle.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GuessWhoRules::agentCharacterChanges();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $editor = app(GuessWhoEditor::class);

        $character = $editor->findCharacter((int) $validated['id']);
        if ($character === null) {
            return Response::error("Guess Who character #{$validated['id']} was not found. Call list-guesswho-characters to see valid ids.");
        }

        $updates = collect($validated)->except('id')->all();
        if ($updates === []) {
            return Response::error('Provide at least one field to update.');
        }

        $character = $editor->changeCharacter(Actor::fromAgent($context), $character, $updates);
        $character->load('category:id,name_ar');

        return Response::structured([
            'updated' => true,
            'character' => app(GuessWhoCharacterPresenter::class)->forAgent($character),
        ]);
    }
}
