<?php

namespace App\Mcp\Tools\Phonebook;

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\AuditedTool;
use App\Services\Phonebook\PhonebookDirectoryService;
use App\Services\Phonebook\PhonebookPresenter;
use App\Services\Phonebook\PhonebookRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Governorates;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('update-phonebook-entry')]
#[Title('Update Phonebook Entry')]
#[Description(
    'Update an existing phonebook entry by id. Only the fields you pass are modified; '
    .'omitted fields remain unchanged. Call list-phonebook-entries first to inspect valid ids.'
)]
#[IsDestructive]
class UpdatePhonebookEntryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Id of the phonebook entry to update.')
                ->required(),

            'category_id' => $schema->string()
                ->description('Optional new category id (from list-phonebook-categories).'),

            'name_ar' => $schema->string()
                ->description('Optional new Arabic service name.'),

            'name_en' => $schema->string()
                ->description('Optional new English service name (empty string clears it).'),

            'number' => $schema->string()
                ->description('Optional new phone or WhatsApp number.'),

            'is_whatsapp' => $schema->boolean()
                ->description('Optional WhatsApp flag.'),

            'source_url' => $schema->string()
                ->description('Optional new verification source URL (empty string clears it).'),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Optional new canonical governorate slug (pass null to clear it).'),

            'official_entity_id' => $schema->string()
                ->nullable()
                ->description('Optional new linked SyOfficial official_entities.id slug (pass null or empty string to clear it).'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility toggle.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::entryChanges();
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
            $entry = app(PhonebookDirectoryService::class)->updateEntry(Actor::fromAgent($context), $id, $attributes);
            $entry->load('category');

            return Response::structured([
                'updated' => true,
                'entry' => app(PhonebookPresenter::class)->entry($entry),
            ]);
        } catch (DirectoryActionException $e) {
            return Response::error($e->getMessage().' Call list-phonebook-entries to see valid ids.');
        }
    }
}
