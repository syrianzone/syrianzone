<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\GovWeb\GovWebRules;
use App\Services\GovWeb\GovWebService;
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
#[Title('List Syrian Government Websites Observatory')]
#[Description(
    'List tracked Syrian government websites from the Government Website Observatory (/gov-web) '
    .'with NANS compliance scores, health status, and summary KPIs. Filter optionally by category, '
    .'health, or q, or pass slug for one site\'s detailed compliance report and scan history.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListGovWebSitesTool extends PublicTool
{
    protected ?int $defaultLimit = 50;

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional tracked site slug to fetch detailed compliance report and monthly audit history.'),

            'category' => $schema->string()
                ->enum(GovWebRules::CATEGORIES)
                ->description('Optional website category filter.'),

            'health' => $schema->string()
                ->enum(GovWebRules::HEALTH_STATUSES)
                ->description('Optional health status filter.'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text.'),

            'limit' => $this->limitField($schema, 'sites'),
            'offset' => $this->offsetField($schema, 'sites'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::govWebSites();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(GovWebService::class);

        $slug = trim((string) ($validated['slug'] ?? ''));
        if ($slug !== '') {
            $detail = $service->showPayload($slug);
            if ($detail === null) {
                return Response::error("Government website '{$slug}' was not found.");
            }

            return Response::structured([
                'site' => $detail,
            ]);
        }

        $data = $service->indexPayload(
            trim((string) ($validated['category'] ?? '')),
            trim((string) ($validated['health'] ?? '')),
            trim((string) ($validated['q'] ?? '')),
        );

        $sites = is_array($data['sites'] ?? null) ? $data['sites'] : [];
        [$sliced, $total, $truncated] = $this->sliceBounded($sites, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'summary' => $data['summary'] ?? [],
            'sites' => $sliced,
        ]);
    }
}
