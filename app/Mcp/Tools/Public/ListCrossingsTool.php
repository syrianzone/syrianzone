<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\Civic\CivicDirectory;
use App\Support\ArabicSearch;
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
    'List active Syrian land and sea border crossings and ports with neighboring country, governorate, '
    .'type, status, direction, operating windows, coordinates, and contact info. Filter optionally by '
    .'type, country, governorate, status, direction, or q, or pass slug for a single crossing.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListCrossingsTool extends PublicTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional crossing slug to fetch a single active crossing in full.'),

            'type' => $schema->string()
                ->description('Optional crossing type filter (crossing or port).'),

            'country' => $schema->string()
                ->description('Optional neighboring country filter (e.g. تركيا, لبنان, الأردن, العراق).'),

            'governorate' => $schema->string()
                ->description('Optional Syrian governorate filter.'),

            'status' => $schema->string()
                ->description('Optional operational status filter (open, closed, opening_soon, unknown).'),

            'direction' => $schema->string()
                ->description('Optional border direction filter (north, south, east, west).'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text (crossing name, slug, country, or governorate).'),

            'limit' => $this->limitField($schema, 'crossings'),
            'offset' => $this->offsetField($schema, 'crossings'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::crossings();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $slug = trim((string) ($validated['slug'] ?? ''));

        if ($slug !== '') {
            $all = app(CivicDirectory::class)->searchPublicCrossings();
            foreach ($all['crossings'] as $crossing) {
                if (($crossing['slug'] ?? null) === $slug) {
                    return Response::structured([
                        'meta' => $all['meta'],
                        'crossing' => $crossing,
                    ]);
                }
            }

            return Response::error("Crossing '{$slug}' was not found.");
        }

        $result = app(CivicDirectory::class)->searchPublicCrossings(
            q: trim((string) ($validated['q'] ?? '')),
            country: trim((string) ($validated['country'] ?? '')),
            direction: trim((string) ($validated['direction'] ?? '')),
        );

        $filtered = $result['crossings'];
        $type = trim((string) ($validated['type'] ?? ''));
        $governorate = trim((string) ($validated['governorate'] ?? ''));
        $status = trim((string) ($validated['status'] ?? ''));

        if ($type !== '') {
            $filtered = array_values(array_filter(
                $filtered,
                fn (array $c): bool => mb_strtolower((string) ($c['type'] ?? '')) === mb_strtolower($type),
            ));
        }

        if ($governorate !== '') {
            $govFold = ArabicSearch::fold($governorate);
            $filtered = array_values(array_filter(
                $filtered,
                fn (array $c): bool => str_contains(ArabicSearch::fold((string) ($c['governorate'] ?? '')), $govFold),
            ));
        }

        if ($status !== '') {
            $filtered = array_values(array_filter(
                $filtered,
                fn (array $c): bool => mb_strtolower((string) ($c['status'] ?? '')) === mb_strtolower($status),
            ));
        }

        [$crossings, $total, $truncated] = $this->sliceBounded($filtered, $request);

        return Response::structured([
            'meta' => $result['meta'],
            'total' => $total,
            'count' => count($crossings),
            'truncated' => $truncated,
            'crossings' => $crossings,
        ]);
    }
}
