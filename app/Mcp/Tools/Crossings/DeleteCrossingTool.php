<?php

namespace App\Mcp\Tools\Crossings;

use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('delete-crossing')]
#[Title('Delete Border Crossing')]
#[Description(
    'Permanently delete a border crossing by numeric id and flush the public crossings cache. '
    .'To hide a crossing while keeping its data, use update-crossing with is_active=false instead. Superadmin only.'
)]
#[IsDestructive]
class DeleteCrossingTool extends CrossingsTool
{
    protected bool $confirmsDeletion = true;

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the crossing to delete permanently.')
                ->min(1)
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::recordId();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $crossing = app(CivicDirectory::class)->crossingOrFail((int) $validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error(sprintf(
                'Crossing with id %d not found. Call list-crossings-admin to see valid ids.',
                $validated['id']
            ));
        }

        $id = (int) $crossing->id;
        $slug = $crossing->slug;
        app(CivicEditor::class)->deleteCrossing(Actor::fromAgent($context), $crossing);

        return Response::structured([
            'deleted' => true,
            'id' => $id,
            'slug' => $slug,
        ]);
    }
}
