<?php

namespace App\Mcp\Tools\Sites;

use App\Models\SyrianSite;
use App\Support\Agents\AgentContext;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-syrian-sites-admin')]
#[Title('List Syrian Sites (Admin)')]
#[Description(
    'List all DB-backed Syrian sites and civic links in admin order, including inactive entries, '
    .'with optional filters for category, active state, and search text. Superadmin only.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListSyrianSitesAdminTool extends SyrianSitesTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'category' => $schema->string()
                ->description('Optional category filter.'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility filter (true for active only, false for hidden only).'),

            'q' => $schema->string()
                ->description('Optional search text matched against name, slug, description, url, or category.'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'count' => $schema->integer(),
            'sites' => $schema->array()
                ->items($schema->object($this->siteOutputProperties($schema))),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'category' => ['sometimes', 'nullable', 'string', 'max:128'],
            'is_active' => ['sometimes', 'boolean'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        $query = SyrianSite::query()->ordered();

        if (! empty($validated['category'])) {
            $query->where('category', $validated['category']);
        }
        if (array_key_exists('is_active', $validated)) {
            $query->where('is_active', (bool) $validated['is_active']);
        }
        if (! empty($validated['q']) && trim((string) $validated['q']) !== '') {
            $q = '%'.trim((string) $validated['q']).'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', $q)
                    ->orWhere('slug', 'like', $q)
                    ->orWhere('description', 'like', $q)
                    ->orWhere('url', 'like', $q)
                    ->orWhere('category', 'like', $q);
            });
        }

        $sites = $query->get();

        return Response::structured([
            'count' => $sites->count(),
            'sites' => $sites->map(fn (SyrianSite $site) => $this->present($site))->values()->all(),
        ]);
    }
}
