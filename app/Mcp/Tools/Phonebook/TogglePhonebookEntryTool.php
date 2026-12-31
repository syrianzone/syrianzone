<?php

namespace App\Mcp\Tools\Phonebook;

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\AuditedTool;
use App\Services\Phonebook\PhonebookDirectoryService;
use App\Services\Phonebook\PhonebookPresenter;
use App\Services\Phonebook\PhonebookRules;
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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('toggle-phonebook-entry')]
#[Title('Show or Hide Phonebook Entry')]
#[Description(
    'Set a phonebook entry active or inactive by stating the target state explicitly. '
    .'Hiding an entry takes it off the public directory while keeping its data intact; '
    .'prefer this over deleting.'
)]
#[IsDestructive]
#[IsIdempotent]
class TogglePhonebookEntryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_TOGGLE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the phonebook entry to show or hide.')
                ->required(),

            'is_active' => $schema->boolean()
                ->description('True to show the entry publicly, false to hide it.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::entryVisibility();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $entry = app(PhonebookDirectoryService::class)->updateEntry(Actor::fromAgent($context), $validated['id'], [
                'is_active' => (bool) $validated['is_active'],
            ]);

            return Response::structured([
                'is_active' => (bool) $entry->is_active,
                'entry' => app(PhonebookPresenter::class)->entry($entry),
            ]);
        } catch (DirectoryActionException $e) {
            return Response::error($e->getMessage().' Call list-phonebook-entries to see valid ids.');
        }
    }
}
