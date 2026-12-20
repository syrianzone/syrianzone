<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Models\Atlas\AtlasUnit;
use App\Services\Atlas\AtlasData;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('get-atlas')]
#[Title('Get Syrian Atlas Indicators & Administrative Units')]
#[Description(
    'Read published demographic, displacement, and geographic datasets from the Syrian Atlas (/atlas). '
    .'Call with no unit (optionally filtered by level: governorate or district) for the full summary, '
    .'or pass a unit id (e.g. "gov:aleppo", "dist:damascus") for one unit\'s cited figures and optional DTM history.'
)]
#[IsReadOnly]
#[IsIdempotent]
class GetAtlasTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'level' => $schema->string()
                ->enum([AtlasUnit::LEVEL_GOVERNORATE, AtlasUnit::LEVEL_DISTRICT])
                ->description('Optional administrative level filter for the summary view (governorate or district).'),

            'unit' => $schema->string()
                ->description('Optional administrative unit id (e.g. "gov:aleppo", "dist:aleppo/dayr-hafir") for single-unit details.'),

            'include_history' => $schema->boolean()
                ->description('When true with unit, also include historical DTM rounds for that unit.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::atlas();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $atlas = app(AtlasData::class);

        $unitId = trim((string) ($validated['unit'] ?? ''));
        if ($unitId !== '') {
            $unit = $atlas->unit($unitId);
            if ($unit === null) {
                return Response::error("Atlas unit '{$unitId}' was not found.");
            }

            $payload = ['unit' => $unit];
            if ((bool) ($validated['include_history'] ?? false)) {
                $payload['history'] = $atlas->unitHistory($unitId);
            }

            return Response::structured($payload);
        }

        $level = isset($validated['level']) && trim((string) $validated['level']) !== ''
            ? trim((string) $validated['level'])
            : null;

        return Response::structured($atlas->summary($level));
    }
}
