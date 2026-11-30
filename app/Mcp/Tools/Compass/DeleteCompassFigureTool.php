<?php

namespace App\Mcp\Tools\Compass;

use App\Mcp\Tools\AuditedTool;
use App\Services\Compass\CompassEditor;
use App\Services\Compass\CompassRoster;
use App\Services\Compass\CompassRules;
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

#[Name('delete-compass-figure')]
#[Title('Delete Compass Figure')]
#[Description(
    'Permanently delete a political compass figure by id and clean up any stored portrait under compass/. '
    .'To hide a figure while keeping its data, use update-compass-figure with enabled=false instead.'
)]
#[IsDestructive]
class DeleteCompassFigureTool extends AuditedTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::COMPASS_FIGURES];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the compass figure to delete permanently.')
                ->min(1)
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(CompassRules::class)->figureRef();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $figure = app(CompassRoster::class)->findFigure($validated['id']);
        if ($figure === null) {
            return Response::error("Compass figure #{$validated['id']} was not found. Call list-compass-figures to see valid ids.");
        }

        // The portrait goes too, when no other figure still uses it.
        app(CompassEditor::class)->deleteFigure(Actor::fromAgent($context), $figure);

        return Response::structured([
            'deleted' => true,
            'id' => (int) $validated['id'],
        ]);
    }
}
