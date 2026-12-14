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

#[Name('create-phonebook-entry')]
#[Title('Create Phonebook Entry')]
#[Description(
    'Create a new phone or WhatsApp service entry inside a phonebook category. '
    .'Call list-phonebook-categories first to obtain a valid category_id. '
    .'If id is omitted, a unique phone_* ULID is generated automatically.'
)]
#[IsDestructive]
class CreatePhonebookEntryTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::PHONEBOOK_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Optional permanent slug (alpha_dash, max 128). Omit to auto-generate a ULID.'),

            'category_id' => $schema->string()
                ->description('Phonebook category id. Get valid ids from list-phonebook-categories.')
                ->required(),

            'name_ar' => $schema->string()
                ->description('Arabic service name. Required.')
                ->required(),

            'name_en' => $schema->string()
                ->description('Optional English service name.'),

            'number' => $schema->string()
                ->description('Phone or WhatsApp number (max 64 chars). Required.')
                ->required(),

            'is_whatsapp' => $schema->boolean()
                ->description('Whether this number is a WhatsApp contact.')
                ->default(false),

            'source_url' => $schema->string()
                ->description('Optional HTTP(S) verification source URL.'),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Optional canonical governorate slug when this number belongs to a specific governorate (e.g. "damascus", "aleppo").'),

            'official_entity_id' => $schema->string()
                ->nullable()
                ->description('Optional linked SyOfficial official_entities.id slug.'),

            'is_active' => $schema->boolean()
                ->description('Whether the entry is visible on the public site.')
                ->default(true),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::storeEntry();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $entry = app(PhonebookDirectoryService::class)->createEntry(Actor::fromAgent($context), $validated);
            $entry->load('category');

            return Response::structured([
                'created' => true,
                'entry' => app(PhonebookPresenter::class)->entry($entry),
            ]);
        } catch (DirectoryActionException $e) {
            return Response::error($e->getMessage());
        }
    }
}
