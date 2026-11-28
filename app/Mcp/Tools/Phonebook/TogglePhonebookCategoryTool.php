<?php

namespace App\Mcp\Tools\Phonebook;

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\AuditedTool;
use App\Models\PhonebookCategory;
use App\Services\Phonebook\PhonebookDirectoryService;
use App\Support\Agents\AgentContext;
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

#[Name('toggle-phonebook-category')]
#[Title('Show or Hide Phonebook Category')]
#[Description(
    'Set a phonebook category active or inactive by stating the target state explicitly. '
    .'Hiding a category takes it and its entries off the public site while keeping all data intact; '
    .'prefer this over deleting.'
)]
#[IsDestructive]
#[IsIdempotent]
class TogglePhonebookCategoryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_TOGGLE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the phonebook category to show or hide.')
                ->required(),

            'is_active' => $schema->boolean()
                ->description('True to show the category publicly, false to hide it.')
                ->required(),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'id' => 'required|string|max:64',
            'is_active' => 'required|boolean',
        ]);

        try {
            $category = app(PhonebookDirectoryService::class)->updateCategory($validated['id'], [
                'is_active' => (bool) $validated['is_active'],
            ]);

            return Response::structured([
                'is_active' => (bool) $category->is_active,
                'category' => $this->present($category),
            ]);
        } catch (DirectoryActionException $e) {
            return Response::error($e->getMessage().' Call list-phonebook-categories to see valid ids.');
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function present(PhonebookCategory $category): array
    {
        return [
            'id' => $category->id,
            'label_ar' => $category->label_ar,
            'label_en' => $category->label_en,
            'icon' => $category->icon,
            'order_column' => (int) $category->order_column,
            'is_active' => (bool) $category->is_active,
        ];
    }
}
