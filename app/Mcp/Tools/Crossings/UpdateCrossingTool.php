<?php

namespace App\Mcp\Tools\Crossings;

use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('update-crossing')]
#[Title('Update Border Crossing')]
#[Description(
    'Update an existing border crossing or port by numeric id and flush the public crossings cache. '
    .'Only passed fields are modified; omitted fields stay unchanged. Call list-crossings-admin first '
    .'to inspect valid ids. Superadmin only.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdateCrossingTool extends CrossingsTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the crossing to update.')
                ->min(1)
                ->required(),

            'slug' => $schema->string()
                ->description('Optional new unique lowercase slug (a-z, 0-9, dashes).'),

            'name_ar' => $schema->string()
                ->description('Optional new Arabic name.'),

            'name_en' => $schema->string()
                ->description('Optional new English name.'),

            'country' => $schema->string()
                ->description('Optional new neighboring country.'),

            'governorate' => $schema->string()
                ->description('Optional new Syrian governorate.'),

            'type' => $schema->string()
                ->enum(['crossing', 'port'])
                ->description('Optional new type: "crossing" or "port".'),

            'status' => $schema->string()
                ->enum(['open', 'closed', 'opening_soon', 'unknown'])
                ->description('Optional new operating status.'),

            'hours_ar' => $schema->string()
                ->description('Optional new operating hours in Arabic.'),

            'notes_ar' => $schema->string()
                ->description('Optional new Arabic notes.'),

            'phone' => $schema->string()
                ->description('Optional new phone number.'),

            'lat' => $schema->number()
                ->description('Optional new latitude (-90 to 90).'),

            'lng' => $schema->number()
                ->description('Optional new longitude (-180 to 180).'),

            'sort_order' => $schema->integer()
                ->description('Optional new sort order.')
                ->min(0),

            'is_active' => $schema->boolean()
                ->description('Optional visibility toggle.'),

            'meta' => $schema->object()
                ->description('Optional replacement metadata object.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::crossingChanges($request->get('id'));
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

        $data = collect($validated)->except('id')->all();

        if ($data === []) {
            return Response::error('Provide at least one field to update.');
        }

        $crossing = app(CivicEditor::class)->updateCrossing(Actor::fromAgent($context), $crossing, $data);

        return Response::structured([
            'updated' => true,
            'crossing' => app(CivicPresenter::class)->crossing($crossing),
        ]);
    }
}
