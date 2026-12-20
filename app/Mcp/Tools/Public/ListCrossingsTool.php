<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-crossings')]
#[Title('List Syrian Border Crossings')]
#[Description(
    'List Syrian land and sea border crossings with neighboring country, direction, operating windows, '
    .'coordinates, and official contact info from resources/data/crossings.json.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListCrossingsTool extends PublicTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'q' => $schema->string()
                ->description('Optional Arabic or English search text (crossing name, slug, or country).'),

            'country' => $schema->string()
                ->description('Optional neighboring country filter (e.g. تركيا, لبنان, الأردن, العراق).'),

            'direction' => $schema->string()
                ->description('Optional border direction filter (north, south, east, west).'),

            'limit' => $this->limitField($schema, 'crossings'),
            'offset' => $this->offsetField($schema, 'crossings'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::publicCrossingFilters();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $result = app(CivicDirectory::class)->searchPublicCrossings(
            q: trim((string) ($validated['q'] ?? '')),
            country: trim((string) ($validated['country'] ?? '')),
            direction: trim((string) ($validated['direction'] ?? '')),
        );

        [$crossings, $total, $truncated] = $this->sliceBounded($result['crossings'], $request);

        return Response::structured([
            'meta' => $result['meta'],
            'total' => $total,
            'count' => count($crossings),
            'truncated' => $truncated,
            'crossings' => $crossings,
        ]);
    }
}
