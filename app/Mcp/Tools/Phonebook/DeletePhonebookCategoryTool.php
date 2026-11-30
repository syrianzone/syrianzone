<?php

namespace App\Mcp\Tools\Phonebook;

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\AuditedTool;
use App\Services\Phonebook\PhonebookDirectoryService;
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

#[Name('delete-phonebook-category')]
#[Title('Delete Phonebook Category')]
#[Description(
    'Permanently delete a phonebook category and every entry inside it via ON DELETE CASCADE. '
    .'This is a hard delete and cannot be undone. To hide a category while keeping its entries, '
    .'use toggle-phonebook-category with is_active=false instead.'
)]
#[IsDestructive]
class DeletePhonebookCategoryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_DELETE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the phonebook category to delete permanently. Every entry inside it is deleted too.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::category();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $entriesDeleted = app(PhonebookDirectoryService::class)->deleteCategory(Actor::fromAgent($context), $validated['id']);

            return Response::structured([
                'deleted' => true,
                'id' => $validated['id'],
                'entries_deleted' => $entriesDeleted,
                'warning' => $entriesDeleted > 0
                    ? sprintf('%d entries were permanently deleted with this category.', $entriesDeleted)
                    : 'The category had no entries.',
            ]);
        } catch (DirectoryActionException $e) {
            return Response::error($e->getMessage().' Call list-phonebook-categories to see valid ids.');
        }
    }
}
