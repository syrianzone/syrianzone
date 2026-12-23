<?php

namespace App\Mcp\Tools\Places;

use App\Services\Places\PlaceModerationService;
use App\Services\Places\PlacePolicy;
use App\Services\Places\PlaceReportService;
use App\Services\Places\PlaceRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('resolve-place-report')]
#[Title('Resolve Place Report')]
#[Description(
    'Resolve an open visitor report against a published Mishwar place. '
    .'Use action="dismiss" if the report is unfounded, or action="unpublish" to uphold it, return the place to '
    .'pending review (removing it from the public map), and close every open report on that place. '
    .'Already-handled reports are refused.'
)]
#[IsDestructive]
class ResolvePlaceReportTool extends PlacesTool
{
    protected array $permissions = [PermissionCatalogue::PLACES_APPROVE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'report_id' => $schema->integer()
                ->description('Id of the open report to resolve. Get these from list-place-reports.')
                ->min(1)
                ->required(),

            'action' => $schema->string()
                ->enum(['dismiss', 'unpublish'])
                ->description('"dismiss" marks the report unfounded; "unpublish" takes the place off the map and closes all open reports on it.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PlaceRules::class)->resolveReport();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);
        $action = (string) $validated['action'];

        return $this->attempt(function () use ($actor, $validated, $action) {
            $report = app(PlaceReportService::class)->resolve(
                actor: $actor,
                id: (int) $validated['report_id'],
                action: $action,
                places: app(PlaceModerationService::class),
                policy: app(PlacePolicy::class),
            );

            if ($report === null) {
                return Response::error(
                    'This report has already been handled. Call list-place-reports to refresh the queue.'
                );
            }

            return Response::structured([
                'id' => $report->id,
                'place_id' => $report->place_id,
                'action' => $action,
                'status' => $action === 'dismiss' ? 'dismissed' : 'resolved',
            ]);
        });
    }
}
