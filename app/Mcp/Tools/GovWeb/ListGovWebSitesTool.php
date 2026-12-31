<?php

namespace App\Mcp\Tools\GovWeb;

use App\Models\GovWebSite;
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

#[Name('list-gov-web-sites')]
#[Title('List Government Websites (Observatory)')]
#[Description(
    'List tracked Syrian government websites in the /gov-web observatory with latest health status, scores, '
    .'upstream directory links (official_entity_id, gov_app_id, syrian_site_id, source_type), '
    .'and optional filters by category, health_status, is_active, and search query.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListGovWebSitesTool extends GovWebTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::GOVWEB_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'category' => $schema->string()
                ->enum(GovWebRules::CATEGORIES)
                ->description('Optional category filter (ministry, governorate, authority, university, govapp, media, embassy, other).'),
            'health_status' => $schema->string()
                ->enum(GovWebRules::HEALTH_STATUSES)
                ->description('Optional latest health status filter (up, degraded, down, geo_blocked, soft_404, unchecked).'),
            'is_active' => $schema->boolean()
                ->description('Optional visibility filter (true for active only, false for inactive only).'),
            'q' => $schema->string()
                ->description('Optional search text matched against slug, Arabic/English name, canonical host, or ministry_slug.'),
            'limit' => $this->limitField($schema, 'sites'),
            'offset' => $this->offsetField($schema, 'sites'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'sites' => $schema->array()
                ->items($schema->object($this->siteOutputProperties($schema))),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovWebRules::adminFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(GovWebService::class);
        $presenter = app(GovWebPresenter::class);

        $sites = $service->listSites(
            category: ($validated['category'] ?? null) ?: null,
            healthStatus: ($validated['health_status'] ?? null) ?: null,
            isActive: array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : null,
            q: ($validated['q'] ?? null) ?: null,
        );

        $presented = $sites->map(static fn (GovWebSite $s): array => $presenter->site($s))->values()->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'sites' => $sliced,
        ]);
    }
}
