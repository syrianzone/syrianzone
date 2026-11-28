<?php

namespace App\Http\Controllers;

use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Support\Facts;
use Inertia\Inertia;

class SyOfficialController extends Controller
{
    public function index(SyOfficialPresenter $presenter)
    {
        $categories = SyOfficialDirectoryService::publicCategories();
        $ministrySlugs = $this->ministrySlugsByEntityId();
        $entities = array_map(
            fn (array $entity): array => $entity + [
                'ministry_slug' => $ministrySlugs[$entity['id']] ?? null,
            ],
            SyOfficialDirectoryService::publicEntities($presenter),
        );

        return Inertia::render('SyOfficial/Index', [
            'initialData' => $entities,
            'categories' => $categories,
        ]);
    }

    /**
     * Map `official_entity_id` => canonical `/ministries/{slug}` slug,
     * preferring current ministries when an entity id is shared with a historical one.
     *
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
