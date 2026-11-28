<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Support\Facts;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * `/syofficial`: its fixed page metadata enriched with an `ItemList` JSON-LD of
 * active official entities, linking ministry/sovereign entities to `/ministries/{slug}`.
 */
final class SyOfficialPreview implements PreviewResolver
{
    public function __construct(
        private readonly SyOfficialPresenter $presenter,
    ) {}

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path !== '/syofficial') {
            return null;
        }

        $page = SeoMeta::fixedPage('/syofficial');
        if ($page === null) {
            return null;
        }

        $base = rtrim((string) config('seo.base_url'), '/');
        $ministrySlugs = $this->ministrySlugsByEntityId();

        try {
            $entities = SyOfficialDirectoryService::publicEntities($this->presenter);
        } catch (\Throwable) {
            $entities = [];
        }

        $items = [];
        foreach ($entities as $index => $entity) {
            $name = trim((string) ($entity['name_ar'] ?? $entity['name'] ?? ''));
            if ($name === '') {
                continue;
            }

            $id = (string) ($entity['id'] ?? '');
            $ministrySlug = $id !== '' ? ($ministrySlugs[$id] ?? null) : null;
            $url = $ministrySlug !== null
                ? $base.'/ministries/'.$ministrySlug
                : $base.'/syofficial?q='.rawurlencode($name);

            $items[] = [
                '@type' => 'ListItem',
                'position' => count($items) + 1,
                'name' => $name,
                'url' => $url,
            ];
        }

        return new Preview(
            title: $page->title,
            description: $page->description,
            canonicalPath: $page->canonicalPath,
            image: $page->image,
            type: $page->type,
            noindex: $page->noindex,
            schema: $page->schema,
            parent: $page->parent,
            shareTitle: $page->shareTitle,
            published: $page->published,
            modified: $page->modified,
            mainEntity: [
                '@type' => 'ItemList',
                'numberOfItems' => count($items),
                'itemListElement' => $items,
            ],
            extraGraph: $page->extraGraph,
            breadcrumbLabel: $page->breadcrumbLabel,
            parents: $page->parents,
        );
    }

    /**
     * @return array<string, string>
     */
    private function ministrySlugsByEntityId(): array
    {
        $map = [];
        foreach (Facts::ministries()['ministries'] as $ministry) {
            $entityId = $ministry['official_entity_id'] ?? null;
            $slug = $ministry['slug'] ?? null;
            if (! is_string($entityId) || $entityId === '' || ! is_string($slug) || $slug === '') {
                continue;
            }
            if (! isset($map[$entityId]) || ($ministry['status'] ?? null) === 'current') {
                $map[$entityId] = $slug;
            }
        }

        return $map;
    }
}
