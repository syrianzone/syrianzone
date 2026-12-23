<?php

namespace App\Mcp\Tools\Public;

use App\Mcp\Rules\PublicMcpRules;
use App\Mcp\Tools\PublicTool;
use App\Services\Civic\CivicDirectory;
use App\Support\ArabicSearch;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-syrian-sites')]
#[Title('List Syrian Websites Directory')]
#[Description(
    'List active Syrian websites in the public /sites directory (projected official entity sites, '
    .'gov app portals, and curated Syrian sites). Filter optionally by category, tag, or q, or pass '
    .'slug for a single site.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListSyrianSitesTool extends PublicTool
{
    protected ?int $defaultLimit = 50;

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional site slug to fetch a single active site.'),

            'category' => $schema->string()
                ->description('Optional site category filter.'),

            'tag' => $schema->string()
                ->description('Optional tag filter (case-insensitive exact tag match).'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text.'),

            'limit' => $this->limitField($schema, 'sites'),
            'offset' => $this->offsetField($schema, 'sites'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PublicMcpRules::syrianSites();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $items = app(CivicDirectory::class)->activeSitePayloads();

        $slug = trim((string) ($validated['slug'] ?? ''));
        if ($slug !== '') {
            foreach ($items as $site) {
                if (($site['slug'] ?? null) === $slug) {
                    return Response::structured([
                        'site' => $site,
                    ]);
                }
            }

            return Response::error("Syrian site '{$slug}' was not found.");
        }

        $category = trim((string) ($validated['category'] ?? ''));
        $tag = trim((string) ($validated['tag'] ?? ''));
        $query = trim((string) ($validated['q'] ?? ''));

        if ($category !== '') {
            $items = array_values(array_filter(
                $items,
                fn (array $s): bool => (string) ($s['category'] ?? '') === $category,
            ));
        }

        if ($tag !== '') {
            $needleTag = mb_strtolower($tag);
            $items = array_values(array_filter($items, function (array $s) use ($needleTag): bool {
                foreach ($s['tags'] ?? [] as $t) {
                    if (mb_strtolower((string) $t) === $needleTag) {
                        return true;
                    }
                }

                return false;
            }));
        }

        $folded = ArabicSearch::fold($query);
        if ($folded !== '') {
            $items = array_values(array_filter($items, function (array $s) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', array_filter([
                    (string) ($s['name'] ?? ''),
                    (string) ($s['slug'] ?? ''),
                    (string) ($s['description'] ?? ''),
                    (string) ($s['category'] ?? ''),
                    (string) ($s['url'] ?? ''),
                ])));

                return str_contains($haystack, $folded);
            }));
        }

        [$sliced, $total, $truncated] = $this->sliceBounded($items, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'sites' => $sliced,
        ]);
    }
}
