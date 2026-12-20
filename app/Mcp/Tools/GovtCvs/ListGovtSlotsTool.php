<?php

namespace App\Mcp\Tools\GovtCvs;

use App\Models\GovtOfficeSlot;
use App\Services\GovtCvs\GovtCvPresenter;
use App\Services\GovtCvs\GovtTenureTracker;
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

#[Name('list-govt-slots')]
#[Title('List Govt Slots')]
#[Description(
    'List all government office slots (e.g. "وزير الطاقة", "محافظ دمشق") with their seniority tier, '
    .'single-seat flag, lifecycle status, current holder, and full tenure holder history.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListGovtSlotsTool extends GovtCvsTool
{
    protected ?int $defaultLimit = 100;

    protected array $anyPermissions = self::READ_PERMISSIONS;

    public function schema(JsonSchema $schema): array
    {
        return [
            'limit' => $this->limitField($schema, 'slots'),
            'offset' => $this->offsetField($schema, 'slots'),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $this->validated($request);

        return $this->attempt(function () use ($request) {
            $slots = app(GovtTenureTracker::class)->slots();
            $presenter = app(GovtCvPresenter::class);
            $presented = $slots->map(fn (GovtOfficeSlot $slot) => $presenter->slotItem($slot))->values()->all();
            [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

            return Response::structured([
                'total' => $total,
                'count' => count($sliced),
                'truncated' => $truncated,
                'slots' => $sliced,
            ]);
        });
    }
}
