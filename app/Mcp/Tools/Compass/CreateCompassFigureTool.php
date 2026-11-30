<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Models\CompassFigure;
use App\Services\Compass\CompassEditor;
use App\Services\Compass\CompassRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Compass\CompassStats;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-compass-figure')]
#[Title('Create Compass Figure')]
#[Description(
    'Create a political compass reference figure with its category, foreign alignment bloc, '
    .'and axis position vector (values between -1 and 1). Figures default to disabled until enabled explicitly.'
)]
#[IsDestructive]
class CreateCompassFigureTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::COMPASS_FIGURES];

    public function schema(JsonSchema $schema): array
    {
        return [
            'name' => $schema->string()
                ->description('Unique display name of the figure.')
                ->required(),

            'category' => $schema->string()
                ->enum(CompassFigure::CATEGORIES)
                ->description('Figure category.')
                ->required(),

            'align' => $schema->string()
                ->description('Foreign alignment bloc (e.g. west, gulf, turkish, east, neutral).')
                ->default('neutral'),

            'positions' => $schema->object()
                ->description('Axis position map keyed by axis id ('.implode(', ', CompassStats::AXIS_IDS).'), numeric values from -1 to 1 or null.')
                ->required(),

            'image_url' => $schema->string()
                ->description('Optional portrait URL.'),

            'image_path' => $schema->string()
                ->description('Optional storage path for the portrait.'),

            'enabled' => $schema->boolean()
                ->description('Whether this figure is active on the public compass.')
                ->default(false),

            'sort_order' => $schema->integer()
                ->description('Optional display sort order (defaults to appending at the end).')
                ->min(0),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->agentFigure();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $figure = app(CompassEditor::class)->createFigure(Actor::fromAgent($context), [
            ...$validated,
            'positions' => CompassEditor::positions($validated['positions']),
        ]);

        return Response::structured([
            'created' => true,
            'figure' => $figure->toAdminPayload(),
        ]);
    }
}
