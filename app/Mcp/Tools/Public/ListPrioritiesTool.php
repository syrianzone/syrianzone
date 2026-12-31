<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Civic\PrioritiesData;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-priorities')]
#[Title('Get Reconstruction Priorities Simulator Data')]
#[Description(
    'Return the Syrian reconstruction priorities simulator dataset (/priorities): files, sub-files, '
    .'budget limits, dependencies, and reference profiles.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPrioritiesTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [];
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        return Response::structured(app(PrioritiesData::class)->all());
    }
}
