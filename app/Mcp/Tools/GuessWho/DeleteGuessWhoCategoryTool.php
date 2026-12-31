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
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('delete-guesswho-category')]
#[Title('Delete Guess Who Category')]
#[Description(
    'Permanently delete a Guess Who category, its characters, and its games (detaching characters from other '
    .'games and cleaning up unused images). Prefer update-guesswho-category with is_active=false to hide it.'
)]
#[IsDestructive]
class DeleteGuessWhoCategoryTool extends AuditedTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::GUESSWHO_MANAGE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->min(1)
                ->description('Numeric id of the category to delete permanently.')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GuessWhoRules::categoryRef();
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

        $editor->deleteCategory(Actor::fromAgent($context), $category);

        return Response::structured([
            'deleted' => true,
            'id' => (int) $validated['id'],
        ]);
    }
}
