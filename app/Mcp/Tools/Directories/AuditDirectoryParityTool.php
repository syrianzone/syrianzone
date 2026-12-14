<?php

namespace App\Mcp\Tools\Directories;

use App\Mcp\Tools\AuditedTool;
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

#[Name('audit-directory-parity')]
#[Title('Audit Cross-Directory Parity & Drift')]
#[Description(
    'Run a read-only parity audit across SyOfficial, GovApps, Syrian Sites, GovWeb Observatory, Syrians Abroad, '
    .'GovtCVs, Promises, and Polls (scoped to your token capabilities). Reports redundant syrian_sites root hosts '
    .'already projected from OfficialEntity/GovApp, active official/app/tracked websites missing from /gov-web, '
    .'unlinked Syrian government/mission resources in /abroad, orphaned /gov-web links, legacy active SyOfficial '
    .'people rows, and unlinked approved promise speakers or active poll candidates matching a published GovtOfficial.'
)]
#[IsReadOnly]
#[IsIdempotent]
class AuditDirectoryParityTool extends AuditedTool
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
            ...PermissionCatalogue::forModule('promises'),
            ...PermissionCatalogue::forModule('polls'),
            PermissionCatalogue::CIVIC_SITES,
        ];
    }

    public function schema(JsonSchema $schema): array
    {
        return [];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'summary' => $schema->object([
                'duplicate_syrian_site_hosts' => $schema->integer(),
                'missing_gov_web_from_official' => $schema->integer(),
                'missing_gov_web_from_govapps' => $schema->integer(),
                'missing_gov_web_from_tracked_sites' => $schema->integer(),
                'unlinked_abroad_syrian_gov' => $schema->integer(),
                'orphaned_gov_web_links' => $schema->integer(),
                'legacy_syofficial_people_entities' => $schema->integer(),
                'unlinked_promise_speakers' => $schema->integer(),
                'unlinked_candidates' => $schema->integer(),
            ]),
            'duplicate_syrian_site_hosts' => $schema->array()->items($schema->object([
                'syrian_site_id' => $schema->integer(),
                'slug' => $schema->string(),
                'name' => $schema->string(),
                'url' => $schema->string(),
                'canonical_host' => $schema->string(),
                'matched_source' => $schema->string()->enum(['official_entity', 'gov_app']),
                'matched_source_id' => $schema->string(),
                'matched_name' => $schema->string(),
                'matched_url' => $schema->string(),
            ])),
            'missing_gov_web_from_official' => $schema->array()->items($schema->object([
                'official_entity_id' => $schema->string(),
                'name_ar' => $schema->string(),
                'category_id' => $schema->string(),
                'url' => $schema->string(),
                'canonical_host' => $schema->string(),
            ])),
            'missing_gov_web_from_govapps' => $schema->array()->items($schema->object([
                'gov_app_id' => $schema->string(),
                'name_ar' => $schema->string(),
                'official_entity_id' => $schema->string()->nullable(),
                'url' => $schema->string(),
                'canonical_host' => $schema->string(),
            ])),
            'missing_gov_web_from_tracked_sites' => $schema->array()->items($schema->object([
                'syrian_site_id' => $schema->integer(),
                'slug' => $schema->string(),
                'name' => $schema->string(),
                'url' => $schema->string(),
                'canonical_host' => $schema->string(),
                'track_in_gov_web' => $schema->boolean(),
                'is_gov_sy' => $schema->boolean(),
            ])),
            'unlinked_abroad_syrian_gov' => $schema->array()->items($schema->object([
                'abroad_resource_id' => $schema->integer(),
                'slug' => $schema->string(),
                'name_ar' => $schema->string(),
                'kind' => $schema->string(),
                'url' => $schema->string(),
                'canonical_host' => $schema->string(),
                'suggested_official_entity_id' => $schema->string()->nullable(),
            ])),
            'orphaned_gov_web_links' => $schema->array()->items($schema->object([
                'gov_web_site_id' => $schema->string(),
                'slug' => $schema->string(),
                'name_ar' => $schema->string(),
                'url' => $schema->string(),
                'link_type' => $schema->string()->enum(['official_entity', 'gov_app', 'syrian_site']),
                'linked_id' => $schema->string(),
                'reason' => $schema->string()->enum(['missing', 'inactive']),
            ])),
            'legacy_syofficial_people_entities' => $schema->array()->items($schema->object([
                'official_entity_id' => $schema->string(),
                'name_ar' => $schema->string(),
                'category_id' => $schema->string(),
                'has_linked_official' => $schema->boolean(),
                'linked_govt_official_id' => $schema->string()->nullable(),
                'linked_govt_official_slug' => $schema->string()->nullable(),
            ])),
            'unlinked_promise_speakers' => $schema->array()->items($schema->object([
                'promise_speaker_id' => $schema->string(),
                'name' => $schema->string(),
                'suggested_govt_official_id' => $schema->string(),
                'suggested_govt_official_slug' => $schema->string(),
                'suggested_govt_official_name_ar' => $schema->string(),
            ])),
            'unlinked_candidates' => $schema->array()->items($schema->object([
                'candidate_id' => $schema->string(),
                'poll_id' => $schema->string(),
                'name' => $schema->string(),
                'suggested_govt_official_id' => $schema->string(),
                'suggested_govt_official_slug' => $schema->string(),
                'suggested_govt_official_name_ar' => $schema->string(),
            ])),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return [];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $service = app(DirectoryParityService::class);
        $allowedModules = $service->allowedModulesFor(Actor::fromAgent($context));

        return Response::structured(
            $service->auditParity($allowedModules)
        );
    }
}
