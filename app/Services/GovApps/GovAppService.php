<?php

namespace App\Services\GovApps;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\Directories\SquareWebpImageService;
use App\Services\GovWeb\GovWebAutoSync;
use App\Support\Auth\Actor;
use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The government-apps directory domain, transport-free.
 *
 * Extracted from GovAppsAdminController so the dashboard and the agent MCP
 * surface share one implementation.
 *
 * Two things differ from SyOfficial and are deliberate, not oversights:
 *
 *  - GovApp soft deletes. A removed app disappears from the admin listing and
 *    the public feed, but the row stays and the id stays taken. Callers must
 *    not assume a deleted id is reusable, and there is no MCP tool that
 *    permanently purges a record.
 *  - The `images` gallery column is only ever seeded empty on create and is
 *    never touched by an update. It is maintained elsewhere, so the agent
 *    surface leaves it alone.
 *
 * Every write takes the Actor performing it and checks GovAppPolicy.
 */
class GovAppService
{
    public const APPS_CACHE_KEY = 'govapps:db_apps_v2';

    public const ICON_DIR = 'govapps';

    public function __construct(
        private readonly SquareWebpImageService $images,
        private readonly GovAppPolicy $policy,
        private readonly ?SafeRemoteImageFetcher $remoteImages = null,
        private readonly ?GovWebAutoSync $govWebAutoSync = null,
    ) {}

    /**
     * @return Collection<int, GovApp>
     */
    public function apps()
    {
        return GovApp::orderBy('order_column')->get();
    }

    /**
     * Soft-deleted apps available to restore in the admin console.
     *
     * @return Collection<int, GovApp>
     */
    public function trashedApps()
    {
        return GovApp::onlyTrashed()->orderByDesc('deleted_at')->get();
    }

    /**
     * The public feed: active apps with their official entity, in order.
     *
     * @return Collection<int, GovApp>
     */
    public function activeApps()
    {
        return GovApp::with('officialEntity')
            ->where('is_active', true)
            ->orderBy('order_column')
            ->get();
    }

    /**
     * Whether the directory has no apps at all, so the public page can seed it.
     */
    public function isEmpty(): bool
    {
        return GovApp::count() === 0;
    }

    /**
     * One active app with its official entity, for the public pages.
     *
     * @throws ModelNotFoundException
     */
    public function activeAppOrFail(string $id): GovApp
    {
        return GovApp::with('officialEntity')
            ->where('id', $id)
            ->where('is_active', true)
            ->firstOrFail();
    }

    /**
     * Latest `/gov-web` compliance summary for this app's web portal, if tracked.
     *
     * @return array{slug: string, url: string, score: int|null, health_status: string, gov_web_url: string}|null
     */
    public function govWebSummary(GovApp $app): ?array
    {
        $site = GovWebSite::query()
            ->where('is_active', true)
            ->where('gov_app_id', (string) $app->id)
            ->first();

        if (! $site instanceof GovWebSite) {
            return null;
        }

        return [
            'slug' => (string) $site->slug,
            'url' => (string) $site->url,
            'score' => $site->latest_score !== null ? (int) $site->latest_score : null,
            'health_status' => (string) $site->latest_health_status,
            'gov_web_url' => '/gov-web/'.$site->slug,
        ];
    }

    /**
     * Up to four other active apps, those of the same official entity first.
     *
     * @return Collection<int, GovApp>
     */
    public function relatedApps(GovApp $app)
    {
        return GovApp::with('officialEntity')
            ->where('is_active', true)
            ->where('id', '!=', $app->id)
            ->orderByRaw('CASE WHEN official_entity_id IS NOT NULL AND official_entity_id = ? THEN 0 ELSE 1 END', [$app->official_entity_id ?? ''])
            ->orderBy('order_column')
            ->limit(4)
            ->get();
    }

    /**
     * The official entities an app can be linked to, for the admin form.
     *
     * @return Collection<int, OfficialEntity>
     */
    public function officialEntityOptions()
    {
        return OfficialEntity::orderBy('name_ar')->get(['id', 'name_ar', 'name']);
    }

    /**
     * @throws DirectoryActionException<404> notFound
     */
    public function find(string $id): GovApp
    {
        $app = GovApp::find($id);

        if ($app === null) {
            throw DirectoryActionException::notFound($id, 'App');
        }

        return $app;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @param  array<string, string|null>  $links  Channel key (`official`, `android`, `apple`) => URL.
     *
     * @throws DirectoryActionException<422> idRequired, idTaken, linksNotKeyed
     * @throws ActionNotAllowed<403> missing
     */
    public function create(Actor $actor, array $attributes, array $links = [], ?UploadedFile $icon = null): GovApp
    {
        $this->policy->authorize($actor, GovAppPolicy::CREATE);

        $this->assertIdFree($attributes['id'] ?? null);

        $app = new GovApp;
        $app->id = $attributes['id'];
        $app->name = $attributes['name'];
        $app->name_ar = $attributes['name_ar'];
        $app->description = $attributes['description'] ?? null;
        $app->description_ar = $attributes['description_ar'] ?? null;
        $app->official_entity_id = $attributes['official_entity_id'] ?? null;
        $app->overview_ar = $attributes['overview_ar'] ?? null;
        $app->features = array_key_exists('features', $attributes) ? $this->filterStringList($attributes['features']) : null;
        $app->requirements = array_key_exists('requirements', $attributes) ? $this->filterStringList($attributes['requirements']) : null;
        $app->faqs = array_key_exists('faqs', $attributes) ? $this->filterFaqs($attributes['faqs']) : null;
        $app->notice = array_key_exists('notice', $attributes) ? $this->filterNotice($attributes['notice']) : null;
        $app->verified_at = $attributes['verified_at'] ?? null;
        $storedIcon = null;
        if ($icon !== null) {
            $storedIcon = $this->images->storeSquareWebp($icon, self::ICON_DIR, $app->id);
        } elseif (! empty($attributes['icon_url']) && is_string($attributes['icon_url'])) {
            $storedIcon = $this->storeIconFromUrl($attributes['icon_url'], $app->id);
        }
        $app->icon = $storedIcon;
        $app->images = [];
        $app->links = $this->filterLinkMap($links);
        $app->order_column = (int) (GovApp::max('order_column') ?? 0) + 1;
        $app->is_active = $attributes['is_active'] ?? true;

        $committed = false;

        try {
            $this->govWebSync()->withSourceLock('gov_app:'.$app->id, function () use ($app, &$committed): void {
                DB::transaction(function () use ($app): void {
                    $app->save();
                    $this->govWebSync()->syncGovApp($app);
                });
                $committed = true;
            });
        } catch (\Throwable $e) {
            if (! $committed && $storedIcon !== null) {
                $this->cleanupStoredIcon($storedIcon);
            }

            throw $e;
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $app;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @param  array<string, string|null>|null  $links  Null leaves the existing map alone.
     *
     * @throws DirectoryActionException<404> notFound
     * @throws DirectoryActionException<422> linksNotKeyed
     * @throws ActionNotAllowed<403> missing
     */
    public function update(Actor $actor, string $id, array $attributes, ?array $links = null, ?UploadedFile $icon = null): GovApp
    {
        $existing = $this->find($id);
        $previousIcon = $existing->icon;

        // The edit form also carries the visibility switch: changing it needs
        // TOGGLE as well, sending it unchanged needs nothing more than EDIT.
        $this->policy->authorize($actor, GovAppPolicy::EDIT);
        if (array_key_exists('is_active', $attributes) && (bool) $attributes['is_active'] !== (bool) $existing->is_active) {
            $this->policy->authorize($actor, GovAppPolicy::TOGGLE);
        }

        $filteredLinks = $links !== null ? $this->filterLinkMap($links) : null;

        $storedIcon = null;
        if ($icon !== null) {
            $storedIcon = $this->images->storeSquareWebp($icon, self::ICON_DIR, $existing->id);
        } elseif (! empty($attributes['icon_url']) && is_string($attributes['icon_url'])) {
            $storedIcon = $this->storeIconFromUrl($attributes['icon_url'], $existing->id);
        }

        $committed = false;

        try {
            $app = $this->govWebSync()->withSourceLock('gov_app:'.$id, function () use ($actor, $id, $attributes, $filteredLinks, $storedIcon, &$committed): GovApp {
                $updated = DB::transaction(function () use ($actor, $id, $attributes, $filteredLinks, $storedIcon): GovApp {
                    /** @var GovApp|null $locked */
                    $locked = GovApp::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'App');
                    }

                    if (array_key_exists('is_active', $attributes) && (bool) $attributes['is_active'] !== (bool) $locked->is_active) {
                        $this->policy->authorize($actor, GovAppPolicy::TOGGLE);
                    }

                    $locked->name = $attributes['name'] ?? $locked->name;
                    $locked->name_ar = $attributes['name_ar'] ?? $locked->name_ar;

                    if (array_key_exists('is_active', $attributes)) {
                        $locked->is_active = (bool) $attributes['is_active'];
                    }

                    if (array_key_exists('description', $attributes)) {
                        $locked->description = $attributes['description'];
                    }
                    if (array_key_exists('description_ar', $attributes)) {
                        $locked->description_ar = $attributes['description_ar'];
                    }
                    if (array_key_exists('official_entity_id', $attributes)) {
                        $locked->official_entity_id = $attributes['official_entity_id'] ?: null;
                    }
                    if (array_key_exists('overview_ar', $attributes)) {
                        $locked->overview_ar = $attributes['overview_ar'];
                    }
                    if (array_key_exists('features', $attributes)) {
                        $locked->features = $this->filterStringList($attributes['features']);
                    }
                    if (array_key_exists('requirements', $attributes)) {
                        $locked->requirements = $this->filterStringList($attributes['requirements']);
                    }
                    if (array_key_exists('faqs', $attributes)) {
                        $locked->faqs = $this->filterFaqs($attributes['faqs']);
                    }
                    if (array_key_exists('notice', $attributes)) {
                        $locked->notice = $this->filterNotice($attributes['notice']);
                    }
                    if (array_key_exists('verified_at', $attributes)) {
                        $locked->verified_at = $attributes['verified_at'] ?: null;
                    }
                    if ($filteredLinks !== null) {
                        $locked->links = $filteredLinks;
                    }
                    if ($storedIcon !== null) {
                        $locked->icon = $storedIcon;
                    }

                    $locked->save();
                    $this->govWebSync()->syncGovApp($locked);

                    return $locked;
                });
                $committed = true;

                return $updated;
            });
        } catch (\Throwable $e) {
            if (! $committed && $storedIcon !== null && $storedIcon !== $previousIcon) {
                $this->cleanupStoredIcon($storedIcon);
            }

            throw $e;
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $app;
    }

    private function cleanupStoredIcon(string $url): void
    {
        try {
            $this->images->deleteStoredUrl($url, self::ICON_DIR);
        } catch (\Throwable) {
            // Best-effort cleanup; never mask the original transaction error.
        }
    }

    private function storeIconFromUrl(string $url, string $appId): ?string
    {
        $fetcher = $this->remoteImages ?? app(SafeRemoteImageFetcher::class);
        $bytes = $fetcher->fetch($url);

        if ($bytes === null) {
            return null;
        }

        return $this->images->storeSquareWebpFromBytes($bytes, self::ICON_DIR, $appId);
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function setActive(Actor $actor, string $id, bool $isActive): GovApp
    {
        $committed = false;

        try {
            $app = $this->govWebSync()->withSourceLock('gov_app:'.$id, function () use ($actor, $id, $isActive, &$committed): GovApp {
                $updated = DB::transaction(function () use ($actor, $id, $isActive): GovApp {
                    /** @var GovApp|null $locked */
                    $locked = GovApp::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'App');
                    }

                    $this->policy->authorize($actor, GovAppPolicy::TOGGLE);

                    $locked->is_active = $isActive;
                    $locked->save();
                    $this->govWebSync()->syncGovApp($locked);

                    return $locked;
                });
                $committed = true;

                return $updated;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $app;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function toggleActive(Actor $actor, string $id): GovApp
    {
        $committed = false;

        try {
            $app = $this->govWebSync()->withSourceLock('gov_app:'.$id, function () use ($actor, $id, &$committed): GovApp {
                $updated = DB::transaction(function () use ($actor, $id): GovApp {
                    /** @var GovApp|null $locked */
                    $locked = GovApp::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'App');
                    }

                    $this->policy->authorize($actor, GovAppPolicy::TOGGLE);

                    $locked->is_active = ! (bool) $locked->is_active;
                    $locked->save();
                    $this->govWebSync()->syncGovApp($locked);

                    return $locked;
                });
                $committed = true;

                return $updated;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $app;
    }

    /**
     * Soft delete. The row and its id survive; use restore() to bring it back.
     *
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function delete(Actor $actor, string $id): GovApp
    {
        $committed = false;

        try {
            $app = $this->govWebSync()->withSourceLock('gov_app:'.$id, function () use ($actor, $id, &$committed): GovApp {
                $deleted = DB::transaction(function () use ($actor, $id): GovApp {
                    /** @var GovApp|null $locked */
                    $locked = GovApp::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'App');
                    }

                    $this->policy->authorize($actor, GovAppPolicy::DELETE);

                    $locked->delete();
                    $this->govWebSync()->syncGovApp($locked);

                    return $locked;
                });
                $committed = true;

                return $deleted;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $app;
    }

    /**
     * Undoing a delete puts the app back in public view, so it needs DELETE
     * and EDIT both.
     *
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function restore(Actor $actor, string $id): GovApp
    {
        $committed = false;

        try {
            $app = $this->govWebSync()->withSourceLock('gov_app:'.$id, function () use ($actor, $id, &$committed): GovApp {
                $restored = DB::transaction(function () use ($actor, $id): GovApp {
                    /** @var GovApp|null $locked */
                    $locked = GovApp::withTrashed()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'App');
                    }

                    $this->policy->authorize($actor, GovAppPolicy::DELETE);
                    $this->policy->authorize($actor, GovAppPolicy::EDIT);

                    $locked->restore();
                    $this->govWebSync()->syncGovApp($locked);

                    return $locked;
                });
                $committed = true;

                return $restored;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $app;
    }

    /**
     * @param  array<int, array{id: string, order_column: int}>  $orders
     * @return int Number of rows written.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorder(Actor $actor, array $orders): int
    {
        $this->policy->authorize($actor, GovAppPolicy::REORDER);

        $written = DB::transaction(function () use ($orders) {
            $count = 0;

            foreach ($orders as $item) {
                $count += GovApp::where('id', $item['id'])->update([
                    'order_column' => (int) $item['order_column'],
                ]);
            }

            return $count;
        });

        $this->flushCache();

        return $written;
    }

    /**
     * Filter `gov_apps.links`, which is an object keyed by channel (`official`,
     * `android`, `apple`) — both the public directory (`GovAppsClient.tsx`) and
     * the admin edit dialog (`AppDialog.tsx`) read links by those keys.
     *
     * Calling `array_values()` previously stripped those keys into a numeric
     * list `[0 => "https://..."]`, making every saved link disappear from both
     * the public page and the edit dialog on reload. Empty values and non-http
     * URLs are dropped while keeping the channel keys intact; a list is refused.
     *
     * @param  array<array-key, mixed>  $links
     * @return array<string, string>
     */
    protected function filterLinkMap(array $links): array
    {
        if ($links !== [] && array_is_list($links)) {
            throw DirectoryActionException::linksNotKeyed();
        }

        $filtered = [];

        foreach ($links as $channel => $url) {
            if (! is_string($channel) || $channel === '' || ! is_string($url)) {
                continue;
            }

            $trimmed = trim($url);
            if ($trimmed === '' || (! str_starts_with($trimmed, 'http://') && ! str_starts_with($trimmed, 'https://'))) {
                continue;
            }

            $filtered[$channel] = $trimmed;
        }

        return $filtered;
    }

    /**
     * @param  array<array-key, mixed>|null  $items
     * @return array<int, string>|null
     */
    protected function filterStringList(?array $items): ?array
    {
        if ($items === null) {
            return null;
        }

        $clean = [];
        foreach ($items as $item) {
            if (! is_string($item)) {
                continue;
            }
            $trimmed = trim($item);
            if ($trimmed !== '') {
                $clean[] = $trimmed;
            }
        }

        return $clean;
    }

    /**
     * @param  array<array-key, mixed>|null  $faqs
     * @return array<int, array{q: string, a: string}>|null
     */
    protected function filterFaqs(?array $faqs): ?array
    {
        if ($faqs === null) {
            return null;
        }

        $clean = [];
        foreach ($faqs as $faq) {
            if (! is_array($faq)) {
                continue;
            }
            $q = is_string($faq['q'] ?? null) ? trim($faq['q']) : '';
            $a = is_string($faq['a'] ?? null) ? trim($faq['a']) : '';
            if ($q !== '' && $a !== '') {
                $clean[] = ['q' => $q, 'a' => $a];
            }
        }

        return $clean;
    }

    /**
     * @return array{tone: string, title: string, body: string, expires_at: ?string}|null
     */
    protected function filterNotice(mixed $notice): ?array
    {
        if (! is_array($notice)) {
            return null;
        }

        $title = is_string($notice['title'] ?? null) ? trim($notice['title']) : '';
        $body = is_string($notice['body'] ?? null) ? trim($notice['body']) : '';
        if ($title === '' && $body === '') {
            return null;
        }

        $tone = is_string($notice['tone'] ?? null) ? trim($notice['tone']) : 'warning';
        if (! in_array($tone, ['destructive', 'warning', 'info'], true)) {
            $tone = 'warning';
        }

        $expiresAt = is_string($notice['expires_at'] ?? null) ? trim($notice['expires_at']) : '';

        return [
            'tone' => $tone,
            'title' => $title,
            'body' => $body,
            'expires_at' => $expiresAt !== '' ? $expiresAt : null,
        ];
    }

    protected function assertIdFree(?string $id): void
    {
        if ($id === null || trim($id) === '') {
            throw DirectoryActionException::idRequired();
        }

        // withTrashed() on purpose: a soft-deleted app still owns its id, so
        // reusing it would collide on the unique primary key and only surface
        // as an opaque driver error.
        if (GovApp::withTrashed()->where('id', $id)->exists()) {
            throw DirectoryActionException::idTaken($id, 'App');
        }
    }

    protected function govWebSync(): GovWebAutoSync
    {
        return $this->govWebAutoSync ?? app(GovWebAutoSync::class);
    }

    protected function flushCache(): void
    {
        Cache::forget(self::APPS_CACHE_KEY);
        Cache::forget(SyrianSite::CACHE_KEY);
    }
}
