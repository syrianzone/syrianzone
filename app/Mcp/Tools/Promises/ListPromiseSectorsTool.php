<?php

namespace App\Mcp\Tools\Promises;

use App\Models\PromiseSector;
use App\Services\Promises\PromisePresenter;
use App\Services\Promises\PromiseSectorService;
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

#[Name('list-promise-sectors')]
#[Title('List Promise Sectors')]
#[Description(
    'List the promise sectors in display order, with whether each is shown and how many promises use it.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPromiseSectorsTool extends PromisesTool
{
    protected ?int $defaultLimit = 100;

    protected array $permissions = [PermissionCatalogue::PROMISES_SPEAKERS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'limit' => $this->limitField($schema, 'sectors'),
            'offset' => $this->offsetField($schema, 'sectors'),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $this->validated($request);

        return $this->attempt(function () use ($request) {
            $presenter = app(PromisePresenter::class);
            $all = app(PromiseSectorService::class)->list()
                ->map(fn (PromiseSector $s) => $presenter->adminSector($s))
                ->values()
                ->all();

            [$sectors, $total, $truncated] = $this->sliceBounded($all, $request);

            return Response::structured([
                'total' => $total,
                'count' => count($sectors),
                'truncated' => $truncated,
                'sectors' => $sectors,
            ]);
        });
    }
}
