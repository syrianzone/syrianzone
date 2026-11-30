<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Models\CompassFigure;
use App\Services\Compass\CompassEditor;
use App\Services\Compass\CompassRoster;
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

#[Name('update-compass-figure')]
#[Title('Update Compass Figure')]
#[Description(
    'Update an existing political compass figure by id. Only the fields you pass are modified; '
    .'call list-compass-figures first to inspect valid ids.'
)]
#[IsDestructive]
class UpdateCompassFigureTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::COMPASS_FIGURES];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the compass figure to update.')
                ->min(1)
                ->required(),

            'name' => $schema->string()
                ->description('Optional new unique display name.'),

            'category' => $schema->string()
                ->enum(CompassFigure::CATEGORIES)
                ->description('Optional new figure category.'),

            'align' => $schema->string()
                ->description('Optional new foreign alignment bloc.'),

            'positions' => $schema->object()
                ->description('Optional axis position map keyed by axis id ('.implode(', ', CompassStats::AXIS_IDS).'), values -1 to 1 or null.'),

            'image_url' => $schema->string()
                ->description('Optional portrait URL.'),

            'image_path' => $schema->string()
                ->description('Optional storage path for the portrait.'),

            'enabled' => $schema->boolean()
                ->description('Optional enabled toggle.'),

            'sort_order' => $schema->integer()
                ->description('Optional sort order.')
                ->min(0),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->agentFigureChanges($request->get('id'));
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $figure = app(CompassRoster::class)->findFigure($validated['id']);
        if ($figure === null) {
            return Response::error("Compass figure #{$validated['id']} was not found. Call list-compass-figures to see valid ids.");
        }

        $updates = collect($validated)->except('id')->all();

        // A null sort order keeps the current one, as the dashboard form does.
        if (array_key_exists('sort_order', $updates) && $updates['sort_order'] === null) {
            unset($updates['sort_order']);
        }

        if (array_key_exists('positions', $updates)) {
            $updates['positions'] = CompassEditor::positions($updates['positions']);
        }

        if ($updates === []) {
            return Response::error('Provide at least one field to update.');
        }

        $figure = app(CompassEditor::class)->updateFigure(Actor::fromAgent($context), $figure, $updates);

        return Response::structured([
            'updated' => true,
            'figure' => $figure->toAdminPayload(),
        ]);
    }
}
