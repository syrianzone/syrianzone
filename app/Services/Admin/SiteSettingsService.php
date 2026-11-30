<?php

namespace App\Services\Admin;

use App\Exceptions\ActionNotAllowed;
use App\Models\SiteSetting;
use App\Support\Auth\Actor;

/**
 * Saves the site settings an admin edits: the navigation (or its reset to the
 * defaults) and the homepage popup. Each save bumps the stored version and
 * flushes the cached copy.
 */
class SiteSettingsService
{
    public function __construct(private readonly SiteSettingsPolicy $policy) {}

    /**
     * Drops the saved navigation so the defaults apply again.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function resetNavigation(Actor $actor): void
    {
        $this->policy->authorize($actor, SiteSettingsPolicy::NAVIGATION);

        SiteSetting::where('key', SiteSetting::SITE_NAVIGATION_KEY)->delete();
        SiteSetting::flushNavigationCache();
    }

    /**
     * Saves validated navigation: built-in items are matched by id or href and
     * keep their built-in id, and the navbar order keeps only known ids, each
     * once, with every item not named appended.
     *
     * @param  array<string, mixed>  $validated
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function saveNavigation(Actor $actor, array $validated): void
    {
        $this->policy->authorize($actor, SiteSettingsPolicy::NAVIGATION);

        $builtInById = [];
        $builtInByHref = [];
        foreach (SiteSetting::defaultNavigationItems() as $builtIn) {
            $builtInById[$builtIn['id']] = $builtIn;
            $builtInByHref[$builtIn['href']] = $builtIn;
        }

        $row = SiteSetting::firstOrNew(['key' => SiteSetting::SITE_NAVIGATION_KEY]);
        $current = is_array($row->value) ? $row->value : SiteSetting::navigationDefaults();

        $normalizedItems = [];
        foreach ($validated['items'] as $idx => $item) {
            $rawId = trim((string) $item['id']);
            $rawHref = trim((string) ($item['href'] ?? ''));
            $base = $builtInById[$rawId] ?? $builtInByHref[$rawId] ?? ($rawHref !== '' ? ($builtInByHref[$rawHref] ?? null) : null);
            if ($base !== null) {
                $item['id'] = $base['id'];
            }
            $normalizedItems[] = SiteSetting::normalizeNavigationItem($item, (int) $idx, $base === null, $base);
        }

        $allIds = array_values(array_map(fn (array $item) => $item['id'], $normalizedItems));
        $navbarOrder = [];
        if (isset($validated['navbarOrder']) && is_array($validated['navbarOrder'])) {
            foreach ($validated['navbarOrder'] as $navId) {
                $navIdStr = (string) $navId;
                $resolvedId = isset($builtInById[$navIdStr])
                    ? $navIdStr
                    : ($builtInByHref[$navIdStr]['id'] ?? $navIdStr);
                if (in_array($resolvedId, $allIds, true) && ! in_array($resolvedId, $navbarOrder, true)) {
                    $navbarOrder[] = $resolvedId;
                }
            }
        } else {
            $navbarOrder = $allIds;
        }

        foreach ($allIds as $id) {
            if (! in_array($id, $navbarOrder, true)) {
                $navbarOrder[] = $id;
            }
        }

        $row->value = [
            'navbarTopCount' => (int) ($validated['navbarTopCount'] ?? $current['navbarTopCount'] ?? 4),
            'useSeparateNavbarOrder' => (bool) ($validated['useSeparateNavbarOrder'] ?? $current['useSeparateNavbarOrder'] ?? false),
            'navbarOrder' => $navbarOrder,
            'items' => $normalizedItems,
            'version' => (int) ($current['version'] ?? 0) + 1,
        ];
        $row->updated_by = $actor->id();
        $row->save();

        SiteSetting::flushNavigationCache();
    }

    /**
     * Saves the validated homepage popup over the defaults.
     *
     * @param  array<string, mixed>  $validated
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function savePopup(Actor $actor, array $validated): void
    {
        $this->policy->authorize($actor, SiteSettingsPolicy::POPUP);

        $row = SiteSetting::firstOrNew(['key' => SiteSetting::HOMEPAGE_POPUP_KEY]);
        $current = is_array($row->value) ? $row->value : SiteSetting::defaults();
        $validated['version'] = (int) ($current['version'] ?? 0) + 1;
        $row->value = array_merge(SiteSetting::defaults(), $validated);
        $row->updated_by = $actor->id();
        $row->save();

        SiteSetting::flushPopupCache();
    }
}
