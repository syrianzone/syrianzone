<?php

use App\Models\SiteSetting;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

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

        $decoded = json_decode($row->value, true);
        if (! is_array($decoded) || ! isset($decoded['items']) || ! is_array($decoded['items'])) {
            return;
        }

        $changed = false;
        foreach ($decoded['items'] as &$item) {
            if (! is_array($item)) {
                continue;
            }
            $id = (string) ($item['id'] ?? '');
            $href = (string) ($item['href'] ?? '');
            if ($id === 'recipes' && str_contains($href, 'food.syrian.zone')) {
                $item['href'] = '/recipes';
                $item['type'] = 'web';
                $item['target'] = '/recipes';
                $item['external'] = false;
                $item['isInternal'] = true;
                $changed = true;
            }
        }
        unset($item);

        if ($changed) {
            DB::table('site_settings')
                ->where('key', SiteSetting::SITE_NAVIGATION_KEY)
                ->update([
                    'value' => json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    'updated_at' => now(),
                ]);

            SiteSetting::flushNavigationCache();
        }
    }

    public function down(): void
    {
        // Additive navigation transition; rolling back leaves internal /recipes intact.
    }
};
