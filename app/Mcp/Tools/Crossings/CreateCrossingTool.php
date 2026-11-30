<?php

namespace App\Mcp\Tools\Crossings;

use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-crossing')]
#[Title('Create Border Crossing')]
#[Description(
    'Create a new border crossing or port in the crossings table and flush the public crossings cache. '
    .'If slug is omitted, one is generated automatically from name_en or name_ar. Superadmin only.'
)]
#[IsDestructive]
class CreateCrossingTool extends CrossingsTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional unique lowercase slug (a-z, 0-9, dashes). Auto-generated if omitted.'),

            'name_ar' => $schema->string()
                ->description('Arabic crossing name. Required.')
                ->required(),

            'name_en' => $schema->string()
                ->description('Optional English crossing name.'),

            'country' => $schema->string()
                ->description('Neighboring country name (e.g. تركيا, لبنان, الأردن, العراق).'),

            'governorate' => $schema->string()
                ->description('Syrian governorate where the crossing is located.'),

            'type' => $schema->string()
                ->enum(['crossing', 'port'])
                ->description('Crossing type: "crossing" or "port". Defaults to "crossing".')
                ->default('crossing'),

            'status' => $schema->string()
                ->enum(['open', 'closed', 'opening_soon', 'unknown'])
                ->description('Operating status. Defaults to "open".')
                ->default('open'),

            'hours_ar' => $schema->string()
                ->description('Operating hours in Arabic.'),

            'notes_ar' => $schema->string()
                ->description('Additional Arabic notes or operational rules.'),

            'phone' => $schema->string()
                ->description('Official contact phone number.'),

            'lat' => $schema->number()
                ->description('Latitude (-90 to 90).'),

            'lng' => $schema->number()
                ->description('Longitude (-180 to 180).'),

            'sort_order' => $schema->integer()
                ->description('Display sort order (defaults to appending at the end).')
                ->min(0),

            'is_active' => $schema->boolean()
                ->description('Whether visible on the public site. Defaults to true.')
                ->default(true),

            'meta' => $schema->object()
                ->description('Optional metadata object (direction, opType, windows, mapsUrl, override, etc.).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::crossing();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);

        $crossing = app(CivicEditor::class)->createCrossing(Actor::fromAgent($context), $data);

        return Response::structured([
            'created' => true,
            'crossing' => app(CivicPresenter::class)->crossing($crossing),
        ]);
    }
}
