<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Models\City;
use App\Services\Transit\PublishedRoutes;
use App\Services\Transit\TransitCities;
use App\Services\Transit\TransitNetwork;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-transit')]
#[Title('List Syrian Public Transit Cities and Routes')]
#[Description(
    'List supported Syrian public transit cities (/transit), fetch published bus/microbus routes '
    .'for a given city_id, or search transit routes and stops by q (optionally scoped to city_id).'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListTransitTool extends PublicTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'city_id' => $schema->string()
                ->description('Optional transit city id (e.g. damascus, aleppo) to list its published routes or scope a search.'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text to search transit routes and stops.'),

            'limit' => $this->limitField($schema, 'cities or routes'),
            'offset' => $this->offsetField($schema, 'cities or routes'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::transit();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $cityId = trim((string) ($validated['city_id'] ?? ''));
        $query = trim((string) ($validated['q'] ?? ''));
        $network = app(TransitNetwork::class);

        if ($query !== '') {
            $cityIds = $cityId !== '' ? City::mapGroup($cityId) : null;
            $result = $network->search($query, $cityIds);
            $routes = is_array($result['routes'] ?? null) ? array_values($result['routes']) : [];
            $stops = is_array($result['stops'] ?? null) ? array_values($result['stops']) : [];

            [$slicedRoutes, $totalRoutes, $routesTruncated] = $this->sliceBounded($routes, $request);
            [$slicedStops, $totalStops, $stopsTruncated] = $this->sliceBounded($stops, $request);

            return Response::structured([
                'city_id' => $cityId !== '' ? $cityId : null,
                'query' => $query,
                'total_routes' => $totalRoutes,
                'total_stops' => $totalStops,
                'truncated' => $routesTruncated || $stopsTruncated,
                'routes' => $slicedRoutes,
                'stops' => $slicedStops,
            ]);
        }

        if ($cityId !== '') {
            if ($network->cityIds($cityId) === null) {
                return Response::error("Transit city '{$cityId}' was not found.");
            }

            $routes = array_values(app(PublishedRoutes::class)->forCity($cityId));
            [$sliced, $total, $truncated] = $this->sliceBounded($routes, $request);

            return Response::structured([
                'city_id' => $cityId,
                'total' => $total,
                'count' => count($sliced),
                'truncated' => $truncated,
                'routes' => $sliced,
            ]);
        }

        $cities = array_values(app(TransitCities::class)->forCards());
        [$sliced, $total, $truncated] = $this->sliceBounded($cities, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'cities' => $sliced,
        ]);
    }
}
