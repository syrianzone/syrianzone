<?php

namespace App\Mcp\Tools\Phonebook;

use App\Mcp\Tools\AuditedTool;
use App\Models\PhonebookEntry;
use App\Services\Phonebook\PhonebookDirectoryService;
use App\Services\Phonebook\PhonebookPresenter;
use App\Services\Phonebook\PhonebookRules;
use App\Support\Agents\AgentContext;
use App\Support\Governorates;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-phonebook-entries')]
#[Title('List Phonebook Entries')]
#[Description(
    'List phone and WhatsApp service entries in the Syrian phonebook directory in display order, '
    .'with category, Arabic/English names, numbers, WhatsApp flag, source URL, and active state. '
    .'Filter by category_id to inspect one category at a time.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPhonebookEntriesTool extends AuditedTool
{
    protected ?int $defaultLimit = 100;

    public function __construct()
    {
        $this->anyPermissions = PermissionCatalogue::forModule('phonebook');
    }

    public function schema(JsonSchema $schema): array
    {
        return [
            'category_id' => $schema->string()
                ->description('Restrict to one phonebook category. Get valid ids from list-phonebook-categories.'),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Restrict to entries tagged with one canonical governorate slug.'),

            'official_entity_id' => $schema->string()
                ->nullable()
                ->description('Restrict to entries linked to a SyOfficial official_entities.id slug.'),

            'only_active' => $schema->boolean()
                ->description('When true, return only entries visible on the public site.')
                ->default(false),

            'limit' => $this->limitField($schema, 'entries'),
            'offset' => $this->offsetField($schema, 'entries'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'entries' => $schema->array()
                ->items($schema->object([
                    'id' => $schema->string(),
                    'category_id' => $schema->string(),
                    'category_label_ar' => $schema->string()->nullable(),
                    'name_ar' => $schema->string(),
                    'name_en' => $schema->string()->nullable(),
                    'number' => $schema->string(),
                    'is_whatsapp' => $schema->boolean(),
                    'source_url' => $schema->string()->nullable(),
                    'governorate_id' => $schema->string()->nullable(),
                    'official_entity_id' => $schema->string()->nullable(),
                    'order_column' => $schema->integer(),
                    'is_active' => $schema->boolean(),
                ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PhonebookRules::entryFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $entries = app(PhonebookDirectoryService::class)->entries()
            ->when(
                isset($validated['category_id']),
                fn ($c) => $c->where('category_id', $validated['category_id']),
            )
            ->when(
                isset($validated['governorate_id']) && $validated['governorate_id'] !== '',
                fn ($c) => $c->where('governorate_id', $validated['governorate_id']),
            )
            ->when(
                isset($validated['official_entity_id']) && $validated['official_entity_id'] !== '',
                fn ($c) => $c->where('official_entity_id', $validated['official_entity_id']),
            )
            ->when(
                ($validated['only_active'] ?? false) === true,
                fn ($c) => $c->where('is_active', true),
            )
            ->values();

        $presented = $entries->map(fn (PhonebookEntry $entry) => app(PhonebookPresenter::class)->entry($entry))->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'entries' => $sliced,
        ]);
    }
}
