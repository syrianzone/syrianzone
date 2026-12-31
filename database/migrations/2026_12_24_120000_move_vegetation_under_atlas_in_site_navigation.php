<?php

use App\Models\SiteSetting;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Vegetation cover moved from Ghars (`/ghars/vegetation`) to Atlas
 * (`/atlas/vegetation`). A navigation menu saved in the admin editor keeps its
 * own copy of every entry, so update it in place without touching custom items.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->moveVegetationEntry(
            fromParent: 'ghars',
            removeId: 'ghars_vegetation',
            removeHref: '/ghars/vegetation',
            toParent: 'atlas',
            newId: 'atlas_vegetation',
            newHref: '/atlas/vegetation',
        );
    }

    public function down(): void
    {
        $this->moveVegetationEntry(
            fromParent: 'atlas',
            removeId: 'atlas_vegetation',
            removeHref: '/atlas/vegetation',
            toParent: 'ghars',
            newId: 'ghars_vegetation',
            newHref: '/ghars/vegetation',
        );
    }

    private function moveVegetationEntry(
        string $fromParent,
        string $removeId,
        string $removeHref,
        string $toParent,
        string $newId,
        string $newHref,
    ): void {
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

        $changed = false;
        $id = fn (mixed $item): string => is_array($item) ? (string) ($item['id'] ?? '') : '';

        foreach ($stored['items'] as &$item) {
            if (! is_array($item)) {
                continue;
            }

            if ($id($item) === $fromParent && is_array($item['subCategories'] ?? null)) {
                $before = count($item['subCategories']);
                $item['subCategories'] = array_values(array_filter(
                    $item['subCategories'],
                    fn (mixed $sub): bool => ! (
                        is_array($sub)
                        && (($sub['id'] ?? null) === $removeId || ($sub['href'] ?? null) === $removeHref)
                    ),
                ));
                if (count($item['subCategories']) !== $before) {
                    $changed = true;
                }
            }

            if ($id($item) === $toParent) {
                $subs = is_array($item['subCategories'] ?? null) ? $item['subCategories'] : [];
                if (! in_array($newHref, array_column($subs, 'href'), true)) {
                    $subs[] = [
                        'id' => $newId,
                        'title' => 'الغطاء النباتي في سوريا',
                        'subtitle' => 'خريطة الغطاء الأرضي ورصد الجفاف والتغير التاريخي',
                        'href' => $newHref,
                        'type' => 'web',
                        'target' => $newHref,
                        'iconKey' => 'ghars',
                        'iconUrl' => null,
                    ];
                    $item['subCategories'] = $subs;
                    $changed = true;
                }
            }
        }
        unset($item);

        if (! $changed) {
            return;
        }

        DB::table('site_settings')
            ->where('key', SiteSetting::SITE_NAVIGATION_KEY)
            ->update([
                'value' => json_encode($stored, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                'updated_at' => now(),
            ]);

        SiteSetting::flushNavigationCache();
    }
};
