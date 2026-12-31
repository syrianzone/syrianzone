<?php

namespace App\Mcp\Tools\Directories;

use App\Mcp\Tools\AuditedTool;
use App\Services\Directories\DirectoryParityRules;
use App\Services\Directories\DirectoryParityService;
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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('lookup-by-host')]
#[Title('Lookup Host Across All Directories')]
#[Description(
    'Given a URL or bare host (e.g. "https://www.mofaex.gov.sy/path" or "mofaex.gov.sy"), look up matching records '
    .'across SyOfficial (official_entities), GovApps (gov_apps), Syrian Sites (syrian_sites), GovWeb Observatory '
    .'(gov_web_sites), Syrians Abroad (abroad_resources), and Phonebook (phonebook_entries) by canonical host. '
    .'Call this before adding a website or directory entry to prevent cross-section duplicates.'
)]
#[IsReadOnly]
#[IsIdempotent]
class LookupByHostTool extends AuditedTool
{
    protected bool $superadminOnly = false;

    public function __construct()
    {
        $this->anyPermissions = [
            ...PermissionCatalogue::forModule('syofficial'),
            ...PermissionCatalogue::forModule('govapps'),
            ...PermissionCatalogue::forModule('govweb'),
            ...PermissionCatalogue::forModule('phonebook'),
            ...PermissionCatalogue::forModule('abroad'),
            ...PermissionCatalogue::forModule('govtcvs'),
            PermissionCatalogue::CIVIC_SITES,
        ];
    }

    public function schema(JsonSchema $schema): array
    {
        return [
            'url' => $schema->string()
                ->description('Full URL or bare domain/host to normalize and search across all directories.')
                ->required(),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'host' => $schema->string(),
            'found' => $schema->boolean(),
            'total_matches' => $schema->integer(),
            'official_entities' => $schema->array()->items($schema->object([
                'id' => $schema->string(),
                'name_ar' => $schema->string(),
                'name' => $schema->string(),
                'category_id' => $schema->string(),
                'url' => $schema->string(),
                'is_active' => $schema->boolean(),
            ])),
            'gov_apps' => $schema->array()->items($schema->object([
                'id' => $schema->string(),
                'name_ar' => $schema->string(),
                'name' => $schema->string(),
                'official_entity_id' => $schema->string()->nullable(),
                'url' => $schema->string(),
                'is_active' => $schema->boolean(),
            ])),
            'syrian_sites' => $schema->array()->items($schema->object([
                'id' => $schema->integer(),
                'slug' => $schema->string(),
                'name' => $schema->string(),
                'category' => $schema->string()->nullable(),
                'url' => $schema->string(),
                'official_entity_id' => $schema->string()->nullable(),
                'track_in_gov_web' => $schema->boolean(),
                'is_active' => $schema->boolean(),
            ])),
            'gov_web_sites' => $schema->array()->items($schema->object([
                'id' => $schema->string(),
                'slug' => $schema->string(),
                'name_ar' => $schema->string(),
                'category' => $schema->string(),
                'url' => $schema->string(),
                'official_entity_id' => $schema->string()->nullable(),
                'gov_app_id' => $schema->string()->nullable(),
                'syrian_site_id' => $schema->integer()->nullable(),
                'latest_score' => $schema->integer()->nullable(),
                'latest_health_status' => $schema->string(),
                'is_active' => $schema->boolean(),
            ])),
            'abroad_resources' => $schema->array()->items($schema->object([
                'id' => $schema->integer(),
                'slug' => $schema->string(),
                'name_ar' => $schema->string(),
                'kind' => $schema->string(),
                'url' => $schema->string(),
                'official_entity_id' => $schema->string()->nullable(),
                'is_active' => $schema->boolean(),
            ])),
            'phonebook_entries' => $schema->array()->items($schema->object([
                'id' => $schema->string(),
                'name_ar' => $schema->string(),
                'number' => $schema->string(),
                'source_url' => $schema->string()->nullable(),
                'governorate_id' => $schema->string()->nullable(),
                'official_entity_id' => $schema->string()->nullable(),
                'is_active' => $schema->boolean(),
            ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return DirectoryParityRules::hostLookup();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(DirectoryParityService::class);
        $allowedModules = $service->allowedModulesFor(Actor::fromAgent($context));

        return Response::structured(
            $service->lookupByHost((string) $validated['url'], $allowedModules)
        );
    }
}
