<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Tools\PublicTool;
use App\Services\Governorates\GovernorateDataService;
use App\Services\Governorates\GovernorateRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-governorates')]
#[Title('List Syrian Governorates')]
#[Description(
    'List all 14 Syrian governorates with their civic metadata, or retrieve full detail for one governorate by id '
    .'(e.g. damascus, aleppo, homs, latakia).'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListGovernoratesTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Optional governorate id (e.g. damascus, rural-damascus, aleppo) to fetch full detail.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovernorateRules::lookup();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $service = app(GovernorateDataService::class);
        $id = trim((string) ($validated['id'] ?? ''));

        if ($id !== '') {
            $detail = $service->forGovernorate($id);
            if ($detail === null) {
                return Response::error("Governorate '{$id}' was not found.");
            }

            return Response::structured($detail);
        }

        $hub = $service->forHub();
        $governorates = is_array($hub['governorates'] ?? null) ? $hub['governorates'] : [];

        return Response::structured([
            'count' => count($governorates),
            'governorates' => $governorates,
        ]);
    }
}
