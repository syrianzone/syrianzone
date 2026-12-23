<?php

namespace App\Mcp\Tools\Abroad;

use App\Models\AbroadResource;
use App\Services\Abroad\AbroadPresenter;
use App\Services\Abroad\AbroadRules;
use App\Services\Abroad\AbroadService;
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

#[Name('list-abroad-resources-admin')]
#[Title('List Syrians-Abroad Resources (Admin)')]
#[Description(
    'List Syrians-abroad directory resources in admin order, including inactive entries and link-check status, '
    .'with optional filters for country, kind, link_status, is_active, and search text.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListAbroadResourcesAdminTool extends AbroadTool
{
    protected ?int $defaultLimit = 100;

    public function __construct()
    {
        $this->anyPermissions = PermissionCatalogue::forModule('abroad');
    }

    public function schema(JsonSchema $schema): array
    {
        return [
            'country' => $schema->string()
                ->description('Optional country slug (e.g. "turkey", "germany") or "global".'),

            'kind' => $schema->string()
                ->enum(AbroadRules::kinds())
                ->description('Optional resource kind filter.'),

            'link_status' => $schema->string()
                ->enum(['ok', 'blocked', 'broken', 'unreachable', 'unchecked'])
                ->description('Optional monthly link-check status filter.'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility filter (true for active only, false for hidden only).'),

            'q' => $schema->string()
                ->description('Optional search text matched against slug, Arabic/original name, publisher, description, or country.'),

            'limit' => $this->limitField($schema, 'resources'),
            'offset' => $this->offsetField($schema, 'resources'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'countries' => $schema->array()->items($schema->object([
                'slug' => $schema->string(),
                'name_ar' => $schema->string(),
                'is_active' => $schema->boolean(),
            ])),
            'resources' => $schema->array()
                ->items($schema->object($this->resourceOutputProperties($schema))),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return AbroadRules::adminFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(AbroadService::class);
        $presenter = app(AbroadPresenter::class);

        $resources = $service->listResources(
            country: ($validated['country'] ?? null) ?: null,
            kind: ($validated['kind'] ?? null) ?: null,
            linkStatus: ($validated['link_status'] ?? null) ?: null,
            isActive: array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : null,
            q: ($validated['q'] ?? null) ?: null,
        );

        $presented = $resources->map(fn (AbroadResource $r) => $presenter->resource($r))->values()->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'countries' => $service->countries()->map(fn ($c) => $presenter->country($c))->values()->all(),
            'resources' => $sliced,
        ]);
    }
}
