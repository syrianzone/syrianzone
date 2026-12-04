<?php

namespace App\Services\GovApps;

use App\Models\GovApp;
use App\Support\ArabicSearch;
use App\Support\Facts;
use App\Support\JsonMap;
use Illuminate\Database\Eloquent\Collection;

/**
 * The single shape a government app is presented in, for the admin UI and for
 * agents. Same contract as the other presenters: one field list, no divergence
 * between what a human sees and what an agent sees.
 */
class GovAppPresenter
{
    /**
     * The public directory page: Arabic-first, with the links shape the page
     * expects even for an app that has none stored.
     *
     * @param  Collection<int, GovApp>  $apps
     * @return list<array{id: string, name: string, name_en: string, description: ?string, icon: ?string, images: list<string>, links: array{official: ?string, android: ?string, apple: ?string}, publisher_name: ?string, has_rich_guide: bool}>
     */
    public function publicItems(Collection $apps): array
    {
        $items = [];
        foreach ($apps as $app) {
            $items[] = $this->publicItem($app);
        }

        return $items;
    }

    /**
     * @return array{id: string, name: string, name_en: string, description: ?string, icon: ?string, images: list<string>, links: array{official: ?string, android: ?string, apple: ?string}, publisher_name: ?string, has_rich_guide: bool}
     */
    public function publicItem(GovApp $app): array
    {
        $entity = $app->relationLoaded('officialEntity') ? $app->officialEntity : null;
        $links = $app->links ?? [];

        return [
            'id' => (string) $app->id,
            'name' => (string) ($app->name_ar ?: $app->name),
            'name_en' => (string) $app->name,
            'description' => $app->description_ar ?: $app->description,
            'icon' => $app->icon,
            'images' => $this->strings($app->images),
            // The three channels the page renders, always present; blank is null.
            'links' => [
                'official' => $this->link($links['official'] ?? null),
                'android' => $this->link($links['android'] ?? null),
                'apple' => $this->link($links['apple'] ?? null),
            ],
            'publisher_name' => $entity?->name_ar ?: $entity?->name,
            'has_rich_guide' => $app->hasRichGuide(),
        ];
    }

    /**
     * Searches the public items by id, both names and the description, folding
     * Arabic spelling variants. A blank query returns every item.
     *
     * @param  list<array{id: string, name: string, name_en: string, description: ?string, icon: ?string, images: list<string>, links: array{official: ?string, android: ?string, apple: ?string}, publisher_name: ?string, has_rich_guide: bool}>  $items
     * @return list<array{id: string, name: string, name_en: string, description: ?string, icon: ?string, images: list<string>, links: array{official: ?string, android: ?string, apple: ?string}, publisher_name: ?string, has_rich_guide: bool}>
     */
    public function search(array $items, string $query): array
    {
        $folded = ArabicSearch::fold($query);
        if ($folded === '') {
            return $items;
        }

        $matches = [];
        foreach ($items as $item) {
            $haystack = ArabicSearch::fold(implode(' ', [
                $item['id'], $item['name'], $item['name_en'], (string) $item['description'],
            ]));
            if (str_contains($haystack, $folded)) {
                $matches[] = $item;
            }
        }

        return $matches;
    }

    /**
     * Full payload for the dedicated `/govapps/{id}` guide page.
     *
     * @return array{id: string, name: string, name_en: string, description: ?string, icon: ?string, images: list<string>, links: array{official: ?string, android: ?string, apple: ?string}, publisher_name: ?string, has_rich_guide: bool, name_ar: ?string, description_ar: ?string, overview_ar: ?string, features: list<string>, requirements: list<string>, faqs: list<array{q: string, a: string}>, notice: array{tone: 'destructive'|'warning'|'info', title: string, body: string, expires_at: ?string}|null, verified_at: ?string, updated_at: ?string, publisher: array{id: string, name_ar: ?string, name: ?string, image: ?string, category_id: ?string, ministry_slug: ?string}|null, store_identifiers: array{android_package: ?string, android_source: ?string, is_direct_apk: bool, apple_id: ?string, apple_source: ?string, official_host: ?string}}
     */
    public function publicDetail(GovApp $app): array
    {
        $app->loadMissing('officialEntity');
        $entity = $app->officialEntity;
        $links = is_array($app->links) ? $app->links : [];
        $ministrySlug = $entity ? $this->ministrySlugForEntity((string) $entity->id) : null;

        return [
            ...$this->publicItem($app),
            'name_ar' => $app->name_ar,
            'description_ar' => $app->description_ar,
            'overview_ar' => $app->overview_ar,
            'features' => $this->strings($app->features),
            'requirements' => $this->strings($app->requirements),
            'faqs' => $this->faqs($app->faqs),
            'notice' => $app->activeNotice(),
            'verified_at' => $app->verified_at?->toDateString(),
            'updated_at' => $app->updated_at?->toDateString(),
            'publisher' => $entity ? [
                'id' => (string) $entity->id,
                'name_ar' => $entity->name_ar,
                'name' => $entity->name,
                'image' => $entity->image,
                'category_id' => $entity->category_id === null ? null : (string) $entity->category_id,
                'ministry_slug' => $ministrySlug,
            ] : null,
            'store_identifiers' => $this->extractStoreIdentifiers($links),
        ];
    }

    private function ministrySlugForEntity(string $entityId): ?string
    {
        if ($entityId === '') {
            return null;
        }

        $matched = null;
        foreach (Facts::ministries()['ministries'] as $ministry) {
            if (($ministry['official_entity_id'] ?? null) !== $entityId) {
                continue;
            }
            $slug = $ministry['slug'] ?? null;
            if (! is_string($slug) || $slug === '') {
                continue;
            }
            if ($matched === null || ($ministry['status'] ?? null) === 'current') {
                $matched = $slug;
            }
        }

        return $matched;
    }

    /**
     * The non-blank strings of a stored JSON list, in order.
     *
     * @return list<string>
     */
    private function strings(mixed $values): array
    {
        $out = [];
        foreach (is_array($values) ? $values : [] as $value) {
            if (is_string($value) && trim($value) !== '') {
                $out[] = $value;
            }
        }

        return $out;
    }

    /**
     * The stored FAQ pairs that have both a question and an answer.
     *
     * @return list<array{q: string, a: string}>
     */
    private function faqs(mixed $values): array
    {
        $out = [];
        foreach (is_array($values) ? $values : [] as $faq) {
            $q = is_array($faq) && is_string($faq['q'] ?? null) ? trim($faq['q']) : '';
            $a = is_array($faq) && is_string($faq['a'] ?? null) ? trim($faq['a']) : '';
            if ($q !== '' && $a !== '') {
                $out[] = ['q' => $q, 'a' => $a];
            }
        }

        return $out;
    }

    private function link(mixed $value): ?string
    {
        return is_string($value) && trim($value) !== '' ? trim($value) : null;
    }

    /**
     * Extract verifiable package / store / domain identifiers and distribution
     * channels from official links so citizens can confirm they are installing
     * the authentic app and download buttons match the real link destination.
     *
     * @param  array<string, mixed>  $links
     * @return array{
     *     android_package: ?string,
     *     android_source: ?string,
     *     is_direct_apk: bool,
     *     apple_id: ?string,
     *     apple_source: ?string,
     *     official_host: ?string
     * }
     */
    public function extractStoreIdentifiers(array $links): array
    {
        $android = is_string($links['android'] ?? null) ? trim($links['android']) : null;
        $apple = is_string($links['apple'] ?? null) ? trim($links['apple']) : null;
        $official = is_string($links['official'] ?? null) ? trim($links['official']) : null;

        $androidSource = $this->classifyAndroidSource($android);
        $androidPackage = null;
        if ($android && $androidSource === 'google_play' && preg_match('/[?&]id=([A-Za-z0-9._-]+)/', $android, $m)) {
            $androidPackage = $m[1];
        }

        $appleSource = $this->classifyAppleSource($apple);
        $appleId = null;
        if ($apple && $appleSource === 'app_store' && preg_match('/\/id(\d+)/', $apple, $m)) {
            $appleId = 'id'.$m[1];
        }

        $officialHost = null;
        if ($official) {
            $host = parse_url($official, PHP_URL_HOST);
            if (is_string($host) && $host !== '') {
                $officialHost = preg_replace('/^www\./i', '', $host);
            }
        }

        return [
            'android_package' => $androidPackage,
            'android_source' => $androidSource,
            'is_direct_apk' => $androidSource === 'direct_apk',
            'apple_id' => $appleId,
            'apple_source' => $appleSource,
            'official_host' => $officialHost,
        ];
    }

    private function classifyAndroidSource(?string $url): ?string
    {
        if ($url === null || $url === '') {
            return null;
        }

        $host = strtolower((string) parse_url($url, PHP_URL_HOST));
        $path = strtolower((string) parse_url($url, PHP_URL_PATH));

        if ($host === 'play.google.com') {
            return 'google_play';
        }

        if ($this->isTelegramHost($host)) {
            return 'telegram';
        }

        if ($host === 'appgallery.huawei.com') {
            return 'huawei_appgallery';
        }

        if (str_ends_with($path, '.apk')) {
            return 'direct_apk';
        }

        return 'website';
    }

    private function classifyAppleSource(?string $url): ?string
    {
        if ($url === null || $url === '') {
            return null;
        }

        $host = strtolower((string) parse_url($url, PHP_URL_HOST));

        if ($host === 'apps.apple.com' || $host === 'itunes.apple.com') {
            return 'app_store';
        }

        if ($host === 'testflight.apple.com') {
            return 'testflight';
        }

        if ($this->isTelegramHost($host)) {
            return 'telegram';
        }

        return 'website';
    }

    private function isTelegramHost(string $host): bool
    {
        return in_array($host, ['t.me', 'telegram.me', 'telegram.dog', 'www.t.me'], true);
    }

    /**
     * @param  Collection<int, GovApp>  $apps
     * @return list<array{id: string, name: string, name_ar: string|null, description: string|null, description_ar: string|null, official_entity_id: string|null, overview_ar: string|null, features: list<string>, requirements: list<string>, faqs: list<array{q: string, a: string}>, notice: array{tone: string, title: string, body: string, expires_at: string|null}|null, verified_at: string|null, has_rich_guide: bool, icon: string|null, images: list<string>, links: array<string, string>, order_column: int, is_active: bool}>
     */
    public function items(Collection $apps): array
    {
        return $apps->map(fn (GovApp $app) => $this->item($app))->values()->all();
    }

    /**
     * An app as the dashboard and the agent tools show it, guide content
     * included. `links` is keyed by channel (official, android, apple), an
     * empty object when there are none.
     *
     * @return array{id: string, name: string, name_ar: string|null, description: string|null, description_ar: string|null, official_entity_id: string|null, overview_ar: string|null, features: list<string>, requirements: list<string>, faqs: list<array{q: string, a: string}>, notice: array{tone: string, title: string, body: string, expires_at: string|null}|null, verified_at: string|null, has_rich_guide: bool, icon: string|null, images: list<string>, links: array<string, string>, order_column: int, is_active: bool}
     */
    public function item(GovApp $app): array
    {
        return [
            'id' => $app->id,
            'name' => $app->name,
            'name_ar' => $app->name_ar,
            'description' => $app->description,
            'description_ar' => $app->description_ar,
            'official_entity_id' => $app->official_entity_id,
            'overview_ar' => $app->overview_ar,
            'features' => is_array($app->features) ? array_values($app->features) : [],
            'requirements' => is_array($app->requirements) ? array_values($app->requirements) : [],
            'faqs' => is_array($app->faqs) ? array_values($app->faqs) : [],
            'notice' => is_array($app->notice) ? $app->notice : null,
            'verified_at' => $app->verified_at?->toDateString(),
            'has_rich_guide' => $app->hasRichGuide(),
            'icon' => $app->icon,
            'images' => $app->images ?? [],
            'links' => JsonMap::of((array) ($app->links ?? [])),
            'order_column' => (int) $app->order_column,
            'is_active' => (bool) $app->is_active,
        ];
    }
}
