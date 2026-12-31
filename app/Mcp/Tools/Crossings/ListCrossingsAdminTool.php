<?php

namespace App\Mcp\Tools\Crossings;

use App\Models\Crossing;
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

#[Name('list-crossings-admin')]
#[Title('List Border Crossings (Admin)')]
#[Description(
    'List all DB-backed Syrian border crossings and ports in admin order, including inactive entries, '
    .'with optional filters for type, status, active state, and search text. Superadmin only.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListCrossingsAdminTool extends CrossingsTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'type' => $schema->string()
                ->enum(['crossing', 'port'])
                ->description('Optional type filter: "crossing" or "port".'),

            'status' => $schema->string()
                ->enum(['open', 'closed', 'opening_soon', 'unknown'])
                ->description('Optional operating status filter.'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility filter (true for active only, false for hidden only).'),

            'q' => $schema->string()
                ->description('Optional search text matched against Arabic/English name, slug, country, or governorate.'),

            'limit' => $this->limitField($schema, 'crossings'),
            'offset' => $this->offsetField($schema, 'crossings'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'crossings' => $schema->array()
                ->items($schema->object($this->crossingOutputProperties($schema))),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::crossingFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $q = trim((string) ($validated['q'] ?? ''));

        $crossings = app(CivicDirectory::class)->searchCrossings(
            type: ($validated['type'] ?? null) ?: null,
            status: ($validated['status'] ?? null) ?: null,
            isActive: array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : null,
            q: $q !== '' ? $q : null,
        );

        $presenter = app(CivicPresenter::class);

        $presented = $crossings->map(fn (Crossing $c) => $presenter->crossing($c))->values()->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'crossings' => $sliced,
        ]);
    }
}
