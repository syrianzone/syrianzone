<?php

namespace App\Mcp\Tools\Ministries;

use App\Models\MinistrySubordinateBody;
use App\Services\Ministries\MinistryDirectoryService;
use App\Services\Ministries\MinistryHierarchyRules;
use App\Services\Ministries\MinistryHierarchyService;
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

#[Name('list-ministry-hierarchy')]
#[Title('List Ministry Hierarchy')]
#[Description(
    'List a Syrian ministry or sovereign body\'s live leadership tiers (non-minister current tenures merged '
    .'with current static deputies) and its subordinate bodies (directorates, agencies, authorities, etc.). '
    .'Pass include_inactive=true to also see deactivated subordinate bodies.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListMinistryHierarchyTool extends MinistryTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::GOVTCVS_VIEW];

    public function schema(JsonSchema $schema): array
    {
        return [
            'ministry_slug' => $schema->string()
                ->description('Slug of the ministry or sovereign body in ministries.json (e.g. "interior", "communications"). Required.')
                ->max(100)
                ->required(),

            'include_inactive' => $schema->boolean()
                ->description('When true, include inactive subordinate bodies in the result. Defaults to false.'),

            'limit' => $this->limitField($schema, 'subordinate bodies'),
            'offset' => $this->offsetField($schema, 'subordinate bodies'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return MinistryHierarchyRules::listHierarchy();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $slug = trim((string) $data['ministry_slug']);
        $includeInactive = (bool) ($data['include_inactive'] ?? false);

        $raw = $this->findMinistryRaw($slug);
        if ($raw === null) {
            return $this->ministryNotFoundResponse($slug);
        }

        $hierarchy = app(MinistryDirectoryService::class)->hierarchyFor($slug) ?? [
            'leadership_tiers' => [],
            'subordinate_bodies' => [],
            'stats' => ['leadership_count' => 0, 'subordinate_bodies_count' => 0],
        ];

        $service = app(MinistryHierarchyService::class);
        $bodies = $service->listBodies($slug, $includeInactive);

        $serializedBodies = $bodies
            ->map(fn (MinistrySubordinateBody $body): array => $service->serializeBody($body))
            ->values()
            ->all();

        $activeCount = $bodies->where('is_active', true)->count();
        [$slicedBodies, $totalBodies, $truncated] = $this->sliceBounded($serializedBodies, $request);

        return Response::structured([
            'ministry' => [
                'slug' => (string) $raw['slug'],
                'name_ar' => (string) $raw['name_ar'],
                'name_en' => (string) ($raw['name_en'] ?? ''),
                'kind' => (string) $raw['kind'],
                'status' => (string) $raw['status'],
            ],
            'leadership_tiers' => $hierarchy['leadership_tiers'],
            'subordinate_bodies' => $slicedBodies,
            'total' => $totalBodies,
            'count' => count($slicedBodies),
            'truncated' => $truncated,
            'stats' => [
                'leadership_count' => $hierarchy['stats']['leadership_count'],
                'subordinate_bodies_count' => $totalBodies,
                'active_subordinate_bodies_count' => $activeCount,
            ],
        ]);
    }
}
