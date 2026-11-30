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

#[Name('delete-guesswho-character')]
#[Title('Delete Guess Who Character')]
#[Description(
    'Permanently delete a Guess Who character by id, clearing references in existing games and '
    .'removing its uploaded image if unused. To disable without deleting, use update-guesswho-character with is_active=false.'
)]
#[IsDestructive]
class DeleteGuessWhoCharacterTool extends AuditedTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::GUESSWHO_MANAGE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the character to delete permanently.')
                ->min(1)
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GuessWhoRules::characterRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $editor = app(GuessWhoEditor::class);

        $character = $editor->findCharacter((int) $validated['id']);
        if ($character === null) {
            return Response::error("Guess Who character #{$validated['id']} was not found. Call list-guesswho-characters to see valid ids.");
        }

        // Detaches it from games first; its image goes when no other character uses it.
        $editor->deleteCharacter(Actor::fromAgent($context), $character);

        return Response::structured([
            'deleted' => true,
            'id' => (int) $validated['id'],
        ]);
    }
}
