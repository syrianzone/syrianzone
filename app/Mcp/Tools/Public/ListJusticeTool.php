<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Civic\JusticeData;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-justice')]
#[Title('Get Transitional Justice Dataset')]
#[Description(
    'Return the Syrian transitional justice dataset (/justice): announced detainees by rank, '
    .'named individuals, and the former regime chain of command.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListJusticeTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [];
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        return Response::structured(app(JusticeData::class)->all());
    }
}
