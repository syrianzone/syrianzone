<?php

namespace App\Mcp\Tools\Crossings;

use App\Models\Crossing;
use App\Support\Agents\AgentContext;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Validation\Rule;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-crossings-admin')]
#[Title('List Border Crossings (Admin)')]
#[Description(
    'List all DB-backed Syrian border crossings and ports in admin order, including inactive entries, '
    .'with optional filters for type, status, active state, and search text. Superadmin only.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListCrossingsAdminTool extends CrossingsTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'type' => $schema->string()
                ->enum(['crossing', 'port'])
                ->description('Optional type filter: "crossing" or "port".'),

            'status' => $schema->string()
                ->enum(['open', 'closed', 'opening_soon', 'unknown'])
                ->description('Optional operating status filter.'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility filter (true for active only, false for hidden only).'),

            'q' => $schema->string()
                ->description('Optional search text matched against Arabic/English name, slug, country, or governorate.'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'count' => $schema->integer(),
            'crossings' => $schema->array()
                ->items($schema->object($this->crossingOutputProperties($schema))),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'type' => ['sometimes', 'nullable', 'string', Rule::in(['crossing', 'port'])],
            'status' => ['sometimes', 'nullable', 'string', Rule::in(['open', 'closed', 'opening_soon', 'unknown'])],
            'is_active' => ['sometimes', 'boolean'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        $query = Crossing::query()->ordered();

        if (! empty($validated['type'])) {
            $query->where('type', $validated['type']);
        }
        if (! empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }
        if (array_key_exists('is_active', $validated)) {
            $query->where('is_active', (bool) $validated['is_active']);
        }
        if (! empty($validated['q']) && trim((string) $validated['q']) !== '') {
            $q = '%'.trim((string) $validated['q']).'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name_ar', 'like', $q)
                    ->orWhere('name_en', 'like', $q)
                    ->orWhere('slug', 'like', $q)
                    ->orWhere('country', 'like', $q)
                    ->orWhere('governorate', 'like', $q);
            });
        }

        $crossings = $query->get();

        return Response::structured([
            'count' => $crossings->count(),
            'crossings' => $crossings->map(fn (Crossing $c) => $this->present($c))->values()->all(),
        ]);
    }
}
