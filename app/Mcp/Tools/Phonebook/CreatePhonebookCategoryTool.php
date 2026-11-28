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

#[Name('create-phonebook-category')]
#[Title('Create Phonebook Category')]
#[Description(
    'Create a new phonebook directory category. The id is a permanent alpha_dash slug (max 64 chars) '
    .'referenced by phonebook entries. The new category is appended to the end of the display order.'
)]
#[IsDestructive]
class CreatePhonebookCategoryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Permanent slug for the category (alpha_dash, max 64), e.g. "emergency". Cannot be changed later.')
                ->required(),

            'label_ar' => $schema->string()
                ->description('Arabic category label. Required.')
                ->required(),

            'label_en' => $schema->string()
                ->description('English category label. Required.')
                ->required(),

            'icon' => $schema->string()
                ->description('Optional icon name (max 64 characters).')
                ->max(64),

            'is_active' => $schema->boolean()
                ->description('Whether the category is visible on the public site. Defaults to true.')
                ->default(true),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'id' => 'required|string|max:64|unique:phonebook_categories,id|alpha_dash',
            'label_ar' => 'required|string|max:255',
            'label_en' => 'required|string|max:255',
            'icon' => 'sometimes|nullable|string|max:64',
            'is_active' => 'sometimes|boolean',
        ]);

        try {
            $category = app(PhonebookDirectoryService::class)->createCategory($validated);

            return Response::structured([
                'created' => true,
                'category' => $this->present($category),
            ]);
        } catch (DirectoryActionException $e) {
            return Response::error($e->getMessage());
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
