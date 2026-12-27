<?php

use App\Models\SiteSetting;
use App\Services\Edge\CloudflareEdgePurge;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Temporarily hides `/martyrs` from any navigation menu previously saved in
 * `site_settings` while leaving the `martyrs` table, suggestions, curated JSON,
 * and portraits intact. Removing the entry from the stored copy also lets
 * `SiteSetting::getNavigation()` re-append it automatically when `/martyrs` is
 * restored to `resources/data/site-modules.json`.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('site_settings')) {
            $row = DB::table('site_settings')
                ->where('key', SiteSetting::SITE_NAVIGATION_KEY)
                ->first();

            if ($row && is_string($row->value)) {
                $stored = json_decode($row->value, true);

                if (is_array($stored) && isset($stored['items']) && is_array($stored['items'])) {
                    $beforeItems = count($stored['items']);
                    $stored['items'] = array_values(array_filter(
                        $stored['items'],
                        static fn (mixed $item): bool => ! (
                            is_array($item)
                            && (($item['id'] ?? null) === 'martyrs' || ($item['href'] ?? null) === '/martyrs')
                        ),
                    ));
                    $changed = count($stored['items']) !== $beforeItems;

                    if (isset($stored['navbarOrder']) && is_array($stored['navbarOrder'])) {
                        $beforeOrder = count($stored['navbarOrder']);
                        $stored['navbarOrder'] = array_values(array_filter(
                            $stored['navbarOrder'],
                            static fn (mixed $entry): bool => $entry !== 'martyrs' && $entry !== '/martyrs',
                        ));
                        $changed = $changed || count($stored['navbarOrder']) !== $beforeOrder;
                    }

                    if ($changed) {
                        DB::table('site_settings')
                            ->where('key', SiteSetting::SITE_NAVIGATION_KEY)
                            ->update([
                                'value' => json_encode($stored, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                                'updated_at' => now(),
                            ]);
                    }
                }
            }
        }

        SiteSetting::flushNavigationCache();
        CloudflareEdgePurge::purgePaths(['/martyrs', '/sitemap.xml', '/llms.txt']);
    }

    public function down(): void
    {
        SiteSetting::flushNavigationCache();
        CloudflareEdgePurge::purgePaths(['/martyrs', '/sitemap.xml', '/llms.txt']);
    }
};
