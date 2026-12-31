<?php

namespace App\Mcp\Tools\GovWeb;

use App\Models\GovWebAudit;
use App\Services\GovWeb\GovWebCatalog;
use App\Services\GovWeb\GovWebPresenter;
use App\Services\GovWeb\GovWebRules;
use App\Services\GovWeb\GovWebService;
use App\Support\Agents\AgentContext;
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

#[Name('get-gov-web-site')]
#[Title('Get Government Website Audit Detail')]
#[Description(
    'Fetch full details for one tracked government website by slug or id, including its upstream directory link '
    .'(official_entity_id, gov_app_id, syrian_site_id, source_type), latest audit snapshot, '
    .'merged NANS rule breakdown, manual checks, and up to 12 monthly audit history entries.'
)]
#[IsReadOnly]
#[IsIdempotent]
class GetGovWebSiteTool extends GovWebTool
{
    protected array $permissions = [PermissionCatalogue::GOVWEB_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Site slug (e.g. "ministry-of-higher-education"). Provide either slug or id.'),
            'id' => $schema->string()
                ->description('Site UUID. Provide either slug or id.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovWebRules::getSite();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $identifier = (string) ($validated['slug'] ?? $validated['id'] ?? '');

        $service = app(GovWebService::class);
        $site = $service->findBySlugOrId($identifier);

        if ($site === null) {
            return Response::error("No GovWebSite exists with identifier \"{$identifier}\". Call list-gov-web-sites to see valid slugs.");
        }

        $presenter = app(GovWebPresenter::class);
        $catalog = app(GovWebCatalog::class);
        $latestAudit = $site->latestAudit;
        $history = $site->audits()
            ->limit(12)
            ->get()
            ->map(static fn (GovWebAudit $a): array => $presenter->historyEntry($a))
            ->values()
            ->all();

        return Response::structured([
            'site' => $presenter->site($site),
            'manual_checks' => is_array($site->manual_checks) ? $site->manual_checks : [],
            'latest_audit' => $latestAudit !== null ? $presenter->audit($latestAudit) : null,
            'rule_breakdown' => $presenter->ruleBreakdown($site, $latestAudit, $catalog),
            'history' => $history,
        ]);
    }
}
