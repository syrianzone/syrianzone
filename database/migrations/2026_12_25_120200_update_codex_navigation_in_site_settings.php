<?php

use App\Models\SiteSetting;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Codex moved from an external Discord link to an internal community hub at
 * `/codex`, with the projects directory at `/codex/projects` and the Syrian
 * GitHub contributors directory at `/codex/explore` (replacing
 * `/syrian-contributors`, which 301-redirects).
 *
 * A navigation menu saved in the admin editor keeps its own copy of every
 * entry, so update `codex` and `contributors` in place without touching custom
 * items.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->updateNavigation(internal: true);
    }

    public function down(): void
    {
        $this->updateNavigation(internal: false);
    }

    private function updateNavigation(bool $internal): void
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

        $changed = false;

        foreach ($stored['items'] as &$item) {
            if (! is_array($item)) {
                continue;
            }

            $itemId = (string) ($item['id'] ?? '');

            if ($itemId === 'codex') {
                if ($internal) {
                    $item['title'] = 'مجتمع كوديكس';
                    $item['subtitle'] = 'مساحة المشاريع السورية مفتوحة المصدر ومجتمع ديسكورد';
                    $item['href'] = '/codex';
                    $item['type'] = 'web';
                    $item['target'] = '/codex';
                    $item['subCategories'] = [
                        [
                            'id' => 'codex_projects',
                            'title' => 'دليل المشاريع المفتوحة',
                            'subtitle' => 'تصفّح المشاريع السورية مفتوحة المصدر على GitHub',
                            'href' => '/codex/projects',
                            'type' => 'web',
                            'target' => '/codex/projects',
                            'iconKey' => 'codex',
                            'iconUrl' => null,
                        ],
                        [
                            'id' => 'codex_explore',
                            'title' => 'المساهمون على GitHub',
                            'subtitle' => 'دليل المطورين والمساهمين السوريين على GitHub',
                            'href' => '/codex/explore',
                            'type' => 'web',
                            'target' => '/codex/explore',
                            'iconKey' => 'contributors',
                            'iconUrl' => null,
                        ],
                    ];
                } else {
                    $item['subtitle'] = 'مجتمع المبرمجين والمصممين السوريين على ديسكورد';
                    $item['href'] = 'https://discord.gg/NqE8849VzA';
                    $item['type'] = 'external';
                    $item['target'] = 'https://discord.gg/NqE8849VzA';
                    $item['subCategories'] = [];
                }
                $changed = true;
            }

            if ($itemId === 'contributors') {
                if ($internal && (($item['href'] ?? null) === '/syrian-contributors')) {
                    $item['href'] = '/codex/explore';
                    $item['target'] = '/codex/explore';
                    $changed = true;
                } elseif (! $internal && (($item['href'] ?? null) === '/codex/explore')) {
                    $item['href'] = '/syrian-contributors';
                    $item['target'] = '/syrian-contributors';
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
