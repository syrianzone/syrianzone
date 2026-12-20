<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\GovApps\GovAppPresenter;
use App\Services\GovApps\GovAppService;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\Cache;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-gov-apps')]
#[Title('List Syrian Government Apps')]
#[Description(
    'List active Syrian government mobile and web applications with official download links, '
    .'publisher details, and guide summaries. Filter optionally by q, or pass id for one app\'s '
    .'full rich guide, requirements, FAQs, and related apps.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListGovAppsTool extends PublicTool
{
    protected ?int $defaultLimit = 50;

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Optional app id to fetch full public guide details and related apps.'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text.'),

            'limit' => $this->limitField($schema, 'apps'),
            'offset' => $this->offsetField($schema, 'apps'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::govApps();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(GovAppService::class);
        $presenter = app(GovAppPresenter::class);

        $id = trim((string) ($validated['id'] ?? ''));
        if ($id !== '') {
            try {
                $app = $service->activeAppOrFail($id);
            } catch (ModelNotFoundException) {
                return Response::error("Government app '{$id}' was not found.");
            }

            return Response::structured([
                'app' => $presenter->publicDetail($app),
                'related' => $presenter->publicItems($service->relatedApps($app)),
            ]);
        }

        $query = trim((string) ($validated['q'] ?? ''));
        $apps = Cache::remember(
            GovAppService::APPS_CACHE_KEY,
            600,
            fn (): array => $presenter->publicItems($service->activeApps()),
        );
        $filtered = $presenter->search($apps, $query);

        [$sliced, $total, $truncated] = $this->sliceBounded($filtered, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'apps' => $sliced,
        ]);
    }
}
