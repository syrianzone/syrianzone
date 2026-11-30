<?php

namespace App\Services\Bootstrap;

use App\Models\CompassFigure;
use App\Models\CompassPersona;
use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\HouseMember2026;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\Promise;
use App\Models\PromiseSector;
use App\Models\PromiseSpeaker;
use App\Models\SiteSetting;
use App\Models\SyrianSite;
use App\Models\WildlifeSpecies;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Everything a client needs before its first screen: the navigation, the
 * homepage popup, the themes, the shared reference lists, and a fingerprint
 * per directory dataset so a client re-fetches only what changed.
 */
class BootstrapPayload
{
    /**
     * @return array{apiVersion: string, navigation: array{navbarTopCount: int, useSeparateNavbarOrder: bool, navbarOrder: list<string>, groups: list<array{id: string, title: string}>, items: list<array{id: string, title: string, subtitle: string, text: string, href: string, type: string, target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null, image: string|null, imageDark: string|null, group: string|null, groupOrder: int|null, isFlag: bool, external: bool, isInternal: bool, enabled: bool, showOnHome: bool, showInNavbar: bool, surfaces: list<string>, subCategories: list<array{id: string, title: string, subtitle: string, href: string, type: 'native'|'web'|'external', target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null}>, sortOrder: int, isCustom: bool}>, version: int}
     */
    public static function navigationDefaults(): array
    {
        $items = static::defaultNavigationItems();

        return [
            'navbarTopCount' => Facts::siteModules()['navbar']['topCount'],
            'useSeparateNavbarOrder' => false,
            'navbarOrder' => array_values(array_map(fn (array $item) => (string) $item['id'], $items)),
            'groups' => static::navigationGroups(),
            'items' => $items,
            'version' => 1,
        ];
    }

    /**
     * Resolve the active site navigation configuration, merging any newly added
     * built-in tools so future code additions never vanish behind an older DB row.
     *
     * @return array{navbarTopCount: int, useSeparateNavbarOrder: bool, navbarOrder: list<string>, groups: list<array{id: string, title: string}>, items: list<array{id: string, title: string, subtitle: string, text: string, href: string, type: string, target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null, image: string|null, imageDark: string|null, group: string|null, groupOrder: int|null, isFlag: bool, external: bool, isInternal: bool, enabled: bool, showOnHome: bool, showInNavbar: bool, surfaces: list<string>, subCategories: list<array{id: string, title: string, subtitle: string, href: string, type: 'native'|'web'|'external', target: string, iconKey: string|null, iconUrl: string|null, iconUrlDark: string|null}>, sortOrder: int, isCustom: bool}>, version: int}, popup: array{enabled: bool, title: string, description: string, buttonText: string, dismissText: string, link: string, version: int}, themes: array{defaults: array{light: string, dark: string}, items: list<array{id: string, nameAr: string, isDark: bool, bg: string, primary: string}>}, reference: array{governorates: list<array{id: string, name_ar: string, name_en: string, lat: float, lng: float, sort_order: int}>, prayerMethods: array{default_method: int, methods: list<array{id: int, name_ar: string, name_en: string, detail: string}>}, mediaBaseUrl: string}, datasetVersions: array<string, string>}
     */
    public function build(): array
    {
        $prayer = Facts::prayer();
        $methods = [];
        foreach ($prayer['methods'] as $method) {
            $methods[] = [
                'id' => (int) $method['id'],
                'name_ar' => (string) $method['name_ar'],
                'name_en' => (string) $method['name_en'],
                'detail' => (string) $method['detail'],
            ];
        }

        $governorates = [];
        foreach (Facts::governorates() as $row) {
            $governorates[] = [
                'id' => (string) $row['id'],
                'name_ar' => (string) $row['name_ar'],
                'name_en' => (string) $row['name_en'],
                'lat' => (float) $row['lat'],
                'lng' => (float) $row['lng'],
                'sort_order' => (int) $row['sort_order'],
            ];
        }

        return [
            'apiVersion' => '1',
            'navigation' => SiteSetting::getNavigation(),
            'popup' => SiteSetting::getPopup(),
            'themes' => $this->themesPayload(),
            'reference' => [
                'governorates' => $governorates,
                'prayerMethods' => ['default_method' => (int) $prayer['default_method'], 'methods' => $methods],
                'mediaBaseUrl' => $this->mediaBaseUrl(),
            ],
            'datasetVersions' => $this->datasetVersions(),
        ];
    }

    /**
     * @return array{defaults: array{light: string, dark: string}, items: list<array{id: string, nameAr: string, isDark: bool, bg: string, primary: string}>}
     */
    private function themesPayload(): array
    {
        $themesData = Facts::themes();
        $defaults = $themesData['theme']['defaults'] ?? [];
        $rawThemes = $themesData['themes'] ?? [];

        $items = [];
        foreach ($rawThemes as $theme) {
            if (! is_array($theme) || empty($theme['id'])) {
                continue;
            }
            $items[] = [
                'id' => (string) $theme['id'],
                'nameAr' => (string) ($theme['nameAr'] ?? $theme['id']),
                'isDark' => (bool) ($theme['isDark'] ?? false),
                'bg' => (string) ($theme['bg'] ?? ''),
                'primary' => (string) ($theme['primary'] ?? ''),
            ];
        }

        return [
            'defaults' => [
                'light' => (string) ($defaults['light'] ?? 'nili'),
                'dark' => (string) ($defaults['dark'] ?? 'nili-night'),
            ],
            'items' => $items,
        ];
    }

    private function mediaBaseUrl(): string
    {
        $url = config('filesystems.disks.r2.url')
            ?: Facts::media()['public_base'];

        return rtrim((string) $url, '/');
    }

    /**
     * Compute lightweight version fingerprints for directory datasets so mobile
     * apps only re-fetch directories whose underlying data has changed.
     *
     * @return array<string, string>
     */
    private function datasetVersions(): array
    {
        return Cache::remember('api_v1_bootstrap_dataset_versions', 60, function (): array {
            return [
                'phonebook' => $this->hashParts([
                    $this->tableStamp((new PhonebookEntry)->getTable()),
                    $this->tableStamp((new PhonebookCategory)->getTable()),
                ]),
                'syofficial' => $this->hashParts([
                    $this->tableStamp((new OfficialEntity)->getTable()),
                    $this->tableStamp((new OfficialCategory)->getTable()),
                ]),
                'govapps' => $this->hashParts([
                    $this->tableStamp((new GovApp)->getTable()),
                ]),
                'wildlife' => $this->hashParts([
                    $this->tableStamp((new WildlifeSpecies)->getTable()),
                    $this->fileStamp(resource_path('data/wildlife.json')),
                ]),
                'promises' => $this->hashParts([
                    $this->tableStamp((new Promise)->getTable()),
                    $this->tableStamp((new PromiseSector)->getTable()),
                    $this->tableStamp((new PromiseSpeaker)->getTable()),
                    $this->fileStamp(resource_path('data/promises.json')),
                    now()->toDateString(),
                ]),
                'govtcvs' => $this->hashParts([
                    $this->tableStamp((new GovtOfficial)->getTable()),
                    $this->tableStamp((new GovtTenure)->getTable()),
                ]),
                'crossings' => $this->hashParts([
                    $this->tableStamp('crossings'),
                    $this->fileStamp(resource_path('data/crossings.json')),
                ]),
                'ministries' => $this->hashParts([
                    $this->fileStamp(resource_path('data/government/ministries.json')),
                ]),
                'sites' => $this->hashParts([
                    $this->tableStamp((new SyrianSite)->getTable()),
                ]),
                'house' => $this->hashParts([
                    $this->tableStamp((new HouseMember2026)->getTable()),
                ]),
                'compass' => $this->hashParts([
                    $this->tableStamp((new CompassFigure)->getTable()),
                    $this->tableStamp((new CompassPersona)->getTable()),
                ]),
                'governorates' => $this->hashParts([
                    $this->fileStamp(resource_path('data/governorates.json')),
                    $this->fileStamp(resource_path('data/governorates/governors.json')),
                ]),
            ];
        });
    }

    private function tableStamp(string $table): string
    {
        try {
            $row = DB::table($table)
                ->selectRaw('COUNT(*) as cnt, MAX(updated_at) as max_updated')
                ->first();

            return sprintf('%s:%d:%s', $table, (int) ($row->cnt ?? 0), (string) ($row->max_updated ?? ''));
        } catch (\Throwable) {
            return $table.':unavailable';
        }
    }

    private function fileStamp(string $path): string
    {
        if (! is_file($path)) {
            return $path.':missing';
        }

        $mtime = @filemtime($path) ?: 0;
        $size = @filesize($path) ?: 0;

        return sprintf('%s:%d:%d', basename($path), $mtime, $size);
    }

    /**
     * @param  array<int, string>  $parts
     */
    private function hashParts(array $parts): string
    {
        return substr(sha1(implode('|', $parts)), 0, 12);
    }
}
