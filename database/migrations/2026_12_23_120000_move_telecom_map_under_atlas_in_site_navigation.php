<?php

use App\Models\SiteSetting;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The telecom map left the main menu for the atlas. A menu saved in the admin
 * editor keeps its own copy of every entry, so the old one would stay behind
 * as a custom link.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('site_settings')) {
            return;
        }

        $row = DB::table('site_settings')
            ->where('key', SiteSetting::SITE_NAVIGATION_KEY)
            ->first();

        if (! $row || ! is_string($row->value)) {
            return;
        }

        $stored = json_decode($row->value, true);
        if (! is_array($stored) || ! isset($stored['items']) || ! is_array($stored['items'])) {
            return;
        }

        $id = fn (mixed $item): string => is_array($item) ? (string) ($item['id'] ?? '') : '';
        $items = array_values(array_filter($stored['items'], fn (mixed $item): bool => $id($item) !== 'telecom_map'));
        if (count($items) === count($stored['items'])) {
            return;
        }

        foreach ($items as &$item) {
            if ($id($item) !== 'atlas') {
                continue;
            }
            $subs = is_array($item['subCategories'] ?? null) ? $item['subCategories'] : [];
            if (! in_array('/atlas/telecom', array_column($subs, 'href'), true)) {
                $subs[] = [
                    'id' => 'atlas_telecom',
                    'title' => 'خريطة الاتصالات',
                    'subtitle' => 'سرعة الإنترنت في كل محافظة ومنطقة والكابلات والمشغّلون',
                    'href' => '/atlas/telecom',
                    'type' => 'web',
                    'target' => '/atlas/telecom',
                    'iconKey' => 'telecom_map',
                ];
            }
            $item['subCategories'] = $subs;
        }
        unset($item);

        $stored['items'] = $items;
        if (is_array($stored['navbarOrder'] ?? null)) {
            $stored['navbarOrder'] = array_values(array_diff($stored['navbarOrder'], ['telecom_map']));
        }

        DB::table('site_settings')
            ->where('key', SiteSetting::SITE_NAVIGATION_KEY)
            ->update([
                'value' => json_encode($stored, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                'updated_at' => now(),
            ]);

        SiteSetting::flushNavigationCache();
    }

    public function down(): void
    {
        // The previous release lists the telecom map in its own defaults.
    }
};
