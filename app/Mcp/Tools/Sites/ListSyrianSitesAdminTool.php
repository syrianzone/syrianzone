<?php

namespace App\Mcp\Tools\Sites;

use App\Models\SyrianSite;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
use App\Support\Agents\AgentContext;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-syrian-sites-admin')]
#[Title('List Syrian Sites (Admin)')]
#[Description(
    'List all DB-backed Syrian sites and civic links in admin order, including inactive entries, '
    .'with optional filters for category, active state, and search text. Superadmin only.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListSyrianSitesAdminTool extends SyrianSitesTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'category' => $schema->string()
                ->description('Optional category filter.'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility filter (true for active only, false for hidden only).'),

            'q' => $schema->string()
                ->description('Optional search text matched against name, slug, description, url, or category.'),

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
        return CivicRules::siteFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $q = trim((string) ($validated['q'] ?? ''));

        $sites = app(CivicDirectory::class)->searchSites(
            category: ($validated['category'] ?? null) ?: null,
            isActive: array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : null,
            q: $q !== '' ? $q : null,
        );

        $presenter = app(CivicPresenter::class);

        $presented = $sites->map(fn (SyrianSite $site) => $presenter->site($site))->values()->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'sites' => $sliced,
        ]);
    }
}
