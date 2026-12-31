<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Services\Compass\CompassAdminStats;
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

#[Name('get-compass-stats')]
#[Title('Get Compass Anonymous Statistics')]
#[Description(
    'Read aggregated anonymous political compass statistics: total opt-in runs, trailing 7-day and 30-day '
    .'counts, axis averages, persona distribution, alignment bloc totals, daily 30-day series, and recent anonymous runs.'
)]
#[IsReadOnly]
#[IsIdempotent]
class GetCompassStatsTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::COMPASS_STATS];

    public function schema(JsonSchema $schema): array
    {
        return [];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        return Response::structured(app(CompassAdminStats::class)->summary());
    }
}
