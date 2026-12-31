<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\Promises\PromiseDirectory;
use App\Services\Promises\PromisePresenter;
use App\Support\Governorates;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-promises')]
#[Title('List Published Public Promises')]
#[Description(
    'List published promises in the Syrian promises tracker (عداد الوعود), with speaker, deadline, '
    .'status, sector, and aggregate public vote counts. Filter optionally by q, state, sector, governorate, '
    .'speaker_id, or institution_id, or pass number for a single promise\'s full details.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListPromisesTool extends PublicTool
{
    protected ?int $defaultLimit = 30;

    public function schema(JsonSchema $schema): array
    {
        return [
            'number' => $schema->integer()
                ->min(1)
                ->description('Optional published promise number to fetch full details, sources, and updates for one promise.'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text.'),

            'state' => $schema->string()
                ->description('Optional display state or status filter (e.g. in_progress, fulfilled, broken, overdue).'),

            'sector' => $schema->string()
                ->description('Optional sector id filter.'),

            'governorate' => $schema->string()
                ->enum(Governorates::slugs())
                ->description('Optional canonical Syrian governorate slug filter (e.g. damascus, aleppo).'),

            'speaker_id' => $schema->string()
                ->description('Optional speaker UUID filter (matches primary speaker or co-speakers).'),

            'institution_id' => $schema->string()
                ->description('Optional official institution id filter.'),

            'limit' => $this->limitField($schema, 'promises'),
            'offset' => $this->offsetField($schema, 'promises'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::promises();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $presenter = app(PromisePresenter::class);

        if (isset($validated['number']) && $validated['number'] !== null) {
            $number = (int) $validated['number'];

            try {
                $promise = app(PromiseDirectory::class)->findPublishedForDetailOrFail($number);
            } catch (ModelNotFoundException) {
                return Response::error("Promise #{$number} was not found.");
            }

            return Response::structured([
                'promise' => $presenter->detail($promise),
            ]);
        }

        $index = $presenter->index();
        $promises = is_array($index['promises'] ?? null) ? $index['promises'] : [];

        $filtered = $presenter->filter(
            $promises,
            trim((string) ($validated['q'] ?? '')),
            trim((string) ($validated['state'] ?? '')),
            trim((string) ($validated['sector'] ?? '')),
            trim((string) ($validated['governorate'] ?? '')),
            trim((string) ($validated['speaker_id'] ?? '')),
            trim((string) ($validated['institution_id'] ?? '')),
        );

        [$sliced, $total, $truncated] = $this->sliceBounded($filtered, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'stats' => $index['stats'] ?? [],
            'promises' => $sliced,
        ]);
    }
}
