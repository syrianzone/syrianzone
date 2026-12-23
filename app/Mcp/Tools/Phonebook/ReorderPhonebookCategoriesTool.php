<?php

namespace App\Mcp\Tools\Phonebook;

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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('reorder-phonebook-categories')]
#[Title('Reorder Phonebook Categories')]
#[Description(
    'Set the display order of phonebook categories. Pass each category id with its target order_column '
    .'counting from 1 (use list-phonebook-categories to inspect current ids).'
)]
#[IsDestructive]
#[IsIdempotent]
class ReorderPhonebookCategoriesTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_REORDER];

    public function schema(JsonSchema $schema): array
    {
        return [
            'orders' => $schema->array()
                ->description('The categories and the display position each should take.')
                ->items($schema->object([
                    'id' => $schema->string()->description('Category id.'),
                    'order_column' => $schema->integer()->description('Display position, counting from 1.'),
                ]))
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::reorderCategories();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $written = app(PhonebookDirectoryService::class)->reorderCategories(Actor::fromAgent($context), $validated['orders']);

        return Response::structured([
            'reordered' => true,
            'categories_updated' => $written,
        ]);
    }
}
