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

#[Name('update-phonebook-category')]
#[Title('Update Phonebook Category')]
#[Description(
    'Update an existing phonebook category\'s labels, icon, or visibility by id. Only the fields you pass '
    .'are modified; omitted fields remain unchanged. Changing is_active also requires phonebook.toggle '
    .'(or use toggle-phonebook-category).'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdatePhonebookCategoryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the phonebook category to update.')
                ->required(),

            'label_ar' => $schema->string()
                ->description('Optional new Arabic label.'),

            'label_en' => $schema->string()
                ->description('Optional new English label.'),

            'icon' => $schema->string()
                ->description('Optional new icon name (max 64 characters). Pass null to clear it.')
                ->max(64),

            'is_active' => $schema->boolean()
                ->description('Optional visibility toggle (requires phonebook.toggle capability).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::categoryChanges();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $id = $validated['id'];
        $attributes = collect($validated)->except('id')->all();

        if ($attributes === []) {
            return Response::error('Provide at least one field to update.');
        }

        try {
            $category = app(PhonebookDirectoryService::class)->updateCategory(Actor::fromAgent($context), $id, $attributes);

            return Response::structured([
                'updated' => true,
                'category' => app(PhonebookPresenter::class)->category($category),
            ]);
        } catch (DirectoryActionException $e) {
            return Response::error($e->getMessage().' Call list-phonebook-categories to see valid ids.');
        }
    }
}
