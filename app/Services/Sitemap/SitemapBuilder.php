<?php

namespace App\Services\Sitemap;

use App\Models\Atlas\AtlasDataset;
use App\Models\Candidate;
use App\Models\City;
use App\Models\Crossing;
use App\Models\EmergencyAlert;
use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\Poll;
use App\Models\Promise;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeList;
use App\Models\Route as TransitRoute;
use App\Models\SyrianSite;
use App\Models\User;
use App\Services\Abroad\AbroadDirectory;
use App\Models\University;
use App\Services\Codex\CodexData;
use App\Services\Universities\UniversityDirectory;
use App\Services\ExternalData\ExternalSheetCache;
use App\Services\Ghars\GharsData;
use App\Services\Jobs\JobDirectory;
use App\Services\Places\PlaceHubService;
use App\Services\Places\PlaceIndexability;
use App\Services\Wildlife\WildlifeData;
use App\Support\Facts;
use App\Support\HouseMembers;
use App\Support\Seo\Pages;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Decides which URLs belong in the sitemap and how fresh each one is. Knows the
 * site's page inventory; knows nothing about XML or HTTP.
 */
class SitemapBuilder
{
    /**
     * @return SitemapUrl[]
     */
    public function build(): array
    {
        $urls = array_merge(
            $this->staticUrls(),
            $this->pollUrls(),
            $this->promiseUrls(),
            $this->govtCvUrls(),
            $this->ministryUrls(),
            $this->govWebUrls(),
            $this->govAppUrls(),
            $this->crossingUrls(),
            $this->alertUrls(),
            $this->abroadUrls(),
            $this->wildlifeUrls(),
            $this->gharsUrls(),
            $this->universityUrls(),
            $this->codexUrls(),
            $this->governorateUrls(),
            $this->prayerCityUrls(),
            $this->ramadanCityUrls(),
            $this->transitCityUrls(),
            $this->houseMemberUrls(),
            $this->placeUrls(),
            $this->placeHubUrls(),
            $this->recipeUrls(),
            $this->recipeCityUrls(),
            $this->recipeListUrls(),
            $this->recipeAuthorUrls(),
        );

        // A path reaching both a static entry and a dynamic source would split
        // that page's ranking signals across two identical <loc>s. The tier-list
        // exclusion below already prevents the one case that exists today; this
        // keeps a future page from reintroducing it silently.
        $seen = [];

        return array_values(array_filter($urls, function (SitemapUrl $url) use (&$seen) {
            if (isset($seen[$url->path])) {
                return false;
            }

            $seen[$url->path] = true;

            return true;
        }));
    }

    /**
     * The fixed pages, from the SEO page table (`resources/data/seo.json`): the
     * same records that give every page its <head>, minus the ones that opt out
     * with `"sitemap": false`. Auth-gated pages (/dashboard, /admin/*), redirect
     * shims (/places, /party, /transit/city/{id}/map, /transit/city/{id}/route/{id}),
     * ephemeral game rooms (/guesswho/room/{code}), shared result snapshots
     * (/compass/s/{shareId}) and infrastructure routes (/healthcheck, /auth/*,
     * /dev/*) have no record there, so they never reach the sitemap.
     *
     * Carries a lastmod only where one can be derived from the content itself.
     * Google discards lastmod site-wide once it catches a sitemap reporting
     * dates that do not match the page, so pages whose freshness we cannot
     * answer for ship without the tag rather than with a deploy timestamp
     * standing in for one.
     *
     * @return SitemapUrl[]
     */
    private function staticUrls(): array
    {
        $lastmod = $this->contentLastmod();

        return array_map(
            fn (array $page) => new SitemapUrl($page[0], $page[1], $page[2], $lastmod[$page[0]] ?? null),
            Pages::sitemapPages(),
        );
    }

    /**
     * Fixed pages that are backed by a table: the newest row is an accurate
     * answer to "when did this page last change". Pages absent from this map
     * are emitted without a lastmod.
     *
     * @return array<string, Carbon>
     */
    private function contentLastmod(): array
    {
        $tierListPoll = Poll::where('slug', Poll::coreSlug())->first();
        $govtCvsLastmod = $this->latestOf([
            GovtOfficial::published()->max('updated_at'),
            GovtTenure::whereHas('official', fn ($q) => $q->published())->max('updated_at'),
        ]);

        return array_filter([
            '/govapps' => $this->latestOf([GovApp::max('updated_at')]),
            '/phonebook' => $this->latestOf([
                PhonebookEntry::max('updated_at'),
                PhonebookCategory::max('updated_at'),
            ]),
            '/syofficial' => $this->latestOf([
                OfficialEntity::max('updated_at'),
                OfficialCategory::max('updated_at'),
            ]),
            // Only approved places reach the public map, so pending and rejected
            // submissions must not move this page's lastmod.
            '/mishwar' => $this->latestOf([
                Place::where('status', 'approved')->max('updated_at'),
            ]),
            '/polls' => $this->latestOf([Poll::where('is_active', true)->max('updated_at')]),
            // Only published promises are public, so the review queue must not
            // move this page's lastmod.
            '/promises' => $this->latestOf([Promise::published()->max('updated_at')]),
            '/govtcvs' => $govtCvsLastmod,
            '/govtcvs/movements' => $govtCvsLastmod,
            '/ministries' => $this->latestOf([
                Facts::ministries()['meta']['updated_at'] ?? null,
                $govtCvsLastmod,
            ]),
            '/tierlist' => $tierListPoll ? $this->pollLastmod($tierListPoll) : null,
            '/tierlist/leaderboard' => $tierListPoll ? $this->leaderboardLastmod($tierListPoll->id) : null,
            '/sites' => $this->latestOf([
                SyrianSite::active()->max('updated_at'),
                $this->sheetTime(ExternalSheetCache::SITES),
            ]),
            '/recipes' => $this->latestOf([Recipe::approved()->max('updated_at')]),
            '/recipes/cities' => $this->latestOf([
                Recipe::approved()->max('updated_at'),
                RecipeCity::max('updated_at'),
            ]),
            '/recipes/lists' => $this->latestOf([RecipeList::publicVisible()->max('updated_at')]),
            '/jobs' => $this->latestOf([$this->jobsCheckedAt()]),
            '/alerts' => $this->latestOf([EmergencyAlert::publicActual()->max('updated_at')]),
            '/gov-web' => $this->latestOf([
                GovWebSite::query()->where('is_active', true)->max('latest_checked_at'),
            ]),
            '/atlas' => $this->latestOf([$this->atlasAsOf()]),
            '/universities' => $this->latestOf([University::active()->max('updated_at')]),
        ]);
    }

    private function jobsCheckedAt(): ?string
    {
        try {
            return app(JobDirectory::class)->checkedAt();
        } catch (\Throwable) {
            return null;
        }
    }

    private function atlasAsOf(): ?string
    {
        try {
            return AtlasDataset::query()->current()->max('retrieved_at');
        } catch (\Throwable) {
            return null;
        }
    }

    private function sheetTime(string $sheet): ?Carbon
    {
        try {
            $fetchedAt = ExternalSheetCache::fetchedAt($sheet);

            return $fetchedAt ? Carbon::parse($fetchedAt) : null;
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * One entry per border crossing or maritime port with a canonical slug.
     *
     * @return SitemapUrl[]
     */
    private function crossingUrls(): array
    {
        $urls = [];

        foreach (Crossing::publicDataset()['crossings'] as $crossing) {
            $asOf = empty($crossing['asOf']) ? null : Carbon::parse((string) $crossing['asOf']);
            $urls[] = new SitemapUrl('/crossings/'.$crossing['slug'], 0.7, 'weekly', $asOf);
        }

        return $urls;
    }

    /**
     * One entry per public official emergency alert (active or archived).
     *
     * @return SitemapUrl[]
     */
    private function alertUrls(): array
    {
        return EmergencyAlert::publicActual()
            ->select(['slug', 'updated_at', 'expires_at', 'is_latest_in_chain'])
            ->orderByDesc('sent_at')
            ->get()
            ->map(static fn (EmergencyAlert $alert): SitemapUrl => new SitemapUrl(
                '/alerts/'.$alert->slug,
                $alert->is_latest_in_chain ? 0.7 : 0.4,
                $alert->expires_at !== null && $alert->expires_at->isFuture() ? 'hourly' : 'monthly',
                $alert->updated_at,
            ))
            ->values()
            ->all();
    }

    /**
     * One page per host country in the Syrians-abroad directory, dated by the
     * latest check of a resource it lists.
     *
     * @return SitemapUrl[]
     */
    private function abroadUrls(): array
    {
        $directory = app(AbroadDirectory::class);
        $urls = [];

        foreach ($directory->countries() as $country) {
            $dates = array_column($directory->resources($country['slug']), 'verified_at');
            $urls[] = new SitemapUrl(
                '/abroad/'.$country['slug'],
                0.6,
                'monthly',
                $dates === [] ? null : Carbon::parse(max($dates)),
            );
        }

        return $urls;
    }

    /**
     * One page per species in the wildlife guide, dated by its last review.
     *
     * @return SitemapUrl[]
     */
    private function wildlifeUrls(): array
    {
        $urls = [];
        foreach (app(WildlifeData::class)->all() as $species) {
            $slug = trim((string) ($species['slug'] ?? ''));
            if ($slug === '') {
                continue;
            }
            $reviewed = ! empty($species['lastReviewed']) ? Carbon::parse((string) $species['lastReviewed']) : null;
            $urls[] = new SitemapUrl('/wild/'.$slug, 0.6, 'monthly', $reviewed);
        }

        return $urls;
    }

    /**
     * One page per plant in the Ghars Syrian plants guide (`/ghars/{slug}`).
     *
     * @return SitemapUrl[]
     */
    private function gharsUrls(): array
    {
        $urls = [];
        foreach (app(GharsData::class)->all() as $plant) {
            $slug = trim((string) ($plant['slug'] ?? ''));
            if ($slug === '') {
                continue;
            }
            $reviewed = ! empty($plant['lastReviewed']) ? Carbon::parse((string) $plant['lastReviewed']) : null;
            $urls[] = new SitemapUrl('/ghars/'.$slug, 0.6, 'monthly', $reviewed);
        }

        return $urls;
    }

    /**
     * Syrian Universities pages (`/universities/{slug}`).
     *
     * @return SitemapUrl[]
     */
    private function universityUrls(): array
    {
        $urls = [];
        foreach (app(UniversityDirectory::class)->all() as $uni) {
            $slug = trim((string) ($uni['slug'] ?? ''));
            if ($slug === '') {
                continue;
            }
            $urls[] = new SitemapUrl('/universities/'.$slug, 0.8, 'monthly', null);
        }

        return $urls;
    }

    /**
     * Codex open-source project pages (`/codex/projects/{slug}`).
     *
     * @return SitemapUrl[]
     */
    private function codexUrls(): array
    {
        $urls = [];
        foreach (app(CodexData::class)->allProjects() as $project) {
            $slug = trim((string) ($project['slug'] ?? ''));
            if ($slug === '') {
                continue;
            }
            $updated = $this->latestOf([$project['repo_pushed_at'] ?? null, $project['updated_at'] ?? null]);
            $urls[] = new SitemapUrl('/codex/projects/'.$slug, 0.7, 'weekly', $updated);
        }

        return $urls;
    }

    /**
     * One landing page per Syrian governorate.
     *
     * @return SitemapUrl[]
     */
    private function governorateUrls(): array
    {
        $urls = [];
        foreach (Facts::governorates() as $gov) {
            $id = trim((string) ($gov['id'] ?? ''));
            if ($id === '') {
                continue;
            }
            $urls[] = new SitemapUrl('/governorates/'.$id, 0.8, 'weekly', null);
        }

        return $urls;
    }

    /**
     * One daily-updated prayer-times landing page per Syrian governorate.
     *
     * @return SitemapUrl[]
     */
    private function prayerCityUrls(): array
    {
        $urls = [];
        foreach (Facts::governorates() as $gov) {
            $id = trim((string) ($gov['id'] ?? ''));
            if ($id === '') {
                continue;
            }
            $urls[] = new SitemapUrl('/muslim/prayer/'.$id, 0.7, 'daily', null);
        }

        return $urls;
    }

    /**
     * One Ramadan imsakiya landing page per Syrian governorate.
     *
     * @return SitemapUrl[]
     */
    private function ramadanCityUrls(): array
    {
        $urls = [];
        foreach (Facts::governorates() as $gov) {
            $id = trim((string) ($gov['id'] ?? ''));
            if ($id === '') {
                continue;
            }
            $urls[] = new SitemapUrl('/muslim/ramadan/'.$id, 0.8, 'daily', null);
        }

        return $urls;
    }

    /**
     * One entry per active government app that has a rich guide populated.
     * Apps without guide content stay out of the sitemap (and canonicalize to
     * /govapps) so thin cards are never indexed as standalone pages.
     *
     * @return SitemapUrl[]
     */
    private function govAppUrls(): array
    {
        return GovApp::query()
            ->where('is_active', true)
            ->whereNotNull('overview_ar')
            ->orderBy('order_column')
            ->get()
            ->filter(fn (GovApp $app) => $app->hasRichGuide())
            ->map(fn (GovApp $app) => new SitemapUrl(
                '/govapps/'.$app->id,
                0.7,
                'monthly',
                $app->updated_at,
            ))
            ->values()
            ->all();
    }

    /**
     * One entry per active poll, plus its leaderboard. The tier-list poll is
     * skipped because /tierlist already covers it.
     *
     * @return SitemapUrl[]
     */
    private function pollUrls(): array
    {
        $polls = Poll::where('is_active', true)
            ->whereNotNull('slug')
            ->where('slug', '!=', Poll::coreSlug())
            ->get();

        $urls = [];

        foreach ($polls as $poll) {
            $urls[] = new SitemapUrl('/polls/'.$poll->slug, 0.7, 'weekly', $this->pollLastmod($poll));
            $urls[] = new SitemapUrl(
                '/polls/'.$poll->slug.'/leaderboard',
                0.6,
                'daily',
                $this->leaderboardLastmod($poll->id)
            );
        }

        return $urls;
    }

    /**
     * One entry per published promise. Unpublished and rejected suggestions
     * 404, so they must never be listed.
     *
     * @return SitemapUrl[]
     */
    private function promiseUrls(): array
    {
        return Promise::published()
            ->orderBy('number')
            ->get(['number', 'updated_at'])
            ->map(fn (Promise $p) => new SitemapUrl('/promises/'.$p->number, 0.7, 'weekly', $p->updated_at))
            ->all();
    }

    /**
     * One entry per published government official profile.
     *
     * @return SitemapUrl[]
     */
    private function govtCvUrls(): array
    {
        return GovtOfficial::published()
            ->orderBy('slug')
            ->get(['slug', 'updated_at'])
            ->map(fn (GovtOfficial $o) => new SitemapUrl('/govtcvs/'.$o->slug, 0.7, 'weekly', $o->updated_at))
            ->all();
    }

    /**
     * One entry per Syrian ministry (current or historical) and sovereign body.
     *
     * @return SitemapUrl[]
     */
    private function ministryUrls(): array
    {
        $data = Facts::ministries();
        $updatedAt = $this->latestOf([$data['meta']['updated_at'] ?? null]);
        $urls = [];

        foreach ($data['ministries'] ?? [] as $ministry) {
            $slug = trim((string) ($ministry['slug'] ?? ''));
            if ($slug === '') {
                continue;
            }
            $priority = ($ministry['status'] ?? 'current') === 'current' ? 0.8 : 0.6;
            $urls[] = new SitemapUrl('/ministries/'.$slug, $priority, 'weekly', $updatedAt);
        }

        return $urls;
    }

    /**
     * One compliance report page per active site in the Government Website Observatory (`/gov-web/{slug}`).
     *
     * @return SitemapUrl[]
     */
    private function govWebUrls(): array
    {
        return GovWebSite::query()
            ->where('is_active', true)
            ->orderBy('slug')
            ->get(['slug', 'latest_checked_at', 'updated_at'])
            ->map(fn (GovWebSite $site) => new SitemapUrl(
                '/gov-web/'.$site->slug,
                0.7,
                'monthly',
                $this->latestOf([$site->latest_checked_at, $site->updated_at]),
            ))
            ->values()
            ->all();
    }

    /**
     * One entry per transit city that has something to show. A city with no
     * published routes renders an empty map, and a thin page costs more than the
     * missing URL does.
     *
     * @return SitemapUrl[]
     */
    private function transitCityUrls(): array
    {
        // The page renders the city's routes, so a newly published route changes
        // it as much as an edit to the city record does. Collected in one grouped
        // query rather than one per city.
        $routeLastmod = TransitRoute::where('status', 'published')
            ->groupBy('city_id')
            ->selectRaw('city_id, MAX(updated_at) as last_updated')
            ->pluck('last_updated', 'city_id');

        // Only the two columns are selected: cities carry PostGIS geometry that
        // would otherwise be hydrated as raw bytes for nothing.
        return City::where('status', 'active')
            ->get(['id', 'updated_at'])
            ->filter(fn ($city) => $routeLastmod->has($city->id))
            ->map(fn ($city) => new SitemapUrl(
                '/transit/city/'.$city->id,
                0.8,
                'weekly',
                $this->latestOf([$city->updated_at, $routeLastmod[$city->id]])
            ))
            ->values()
            ->all();
    }

    /**
     * One profile page per member of the 2026 People's Assembly snapshot.
     *
     * @return SitemapUrl[]
     */
    private function houseMemberUrls(): array
    {
        return array_map(
            fn (array $member) => new SitemapUrl('/house/members/'.$member['member_number'], 0.6, 'monthly', null),
            HouseMembers::all(),
        );
    }

    /**
     * One entry per indexable approved Mishwar place. Thin places (fewer than
     * 15 words AND at most 1 photo) carry `noindex` and stay out of the sitemap.
     *
     * @return SitemapUrl[]
     */
    private function placeUrls(): array
    {
        $photoStats = DB::table('place_photos')
            ->selectRaw('place_id, COUNT(*) as photos_count, MAX(updated_at) as last_photo_updated_at')
            ->groupBy('place_id')
            ->get()
            ->keyBy('place_id');

        return Place::query()
            ->where('status', 'approved')
            ->orderBy('id')
            ->get(['id', 'name', 'description', 'status', 'updated_at'])
            ->filter(function (Place $place) use ($photoStats): bool {
                $photoCount = (int) ($photoStats[$place->id]->photos_count ?? 0);

                return PlaceIndexability::isIndexable($place, $photoCount);
            })
            ->map(function (Place $place) use ($photoStats): SitemapUrl {
                $lastPhoto = $photoStats[$place->id]->last_photo_updated_at ?? null;

                return new SitemapUrl(
                    $place->publicPath(),
                    0.6,
                    'monthly',
                    $this->latestOf([$place->updated_at, $lastPhoto]),
                );
            })
            ->values()
            ->all();
    }

    /**
     * Indexable Mishwar governorate and category hubs.
     *
     * @return SitemapUrl[]
     */
    private function placeHubUrls(): array
    {
        return app(PlaceHubService::class)->sitemapHubs();
    }

    /**
     * One entry per approved recipe (`/recipes/{slug}`).
     *
     * @return SitemapUrl[]
     */
    private function recipeUrls(): array
    {
        return Recipe::approved()
            ->orderBy('id')
            ->get(['slug', 'updated_at'])
            ->map(fn (Recipe $recipe) => new SitemapUrl(
                '/recipes/'.$recipe->slug,
                0.7,
                'monthly',
                $recipe->updated_at,
            ))
            ->all();
    }

    /**
     * One entry per recipe city that has at least one approved recipe.
     *
     * @return SitemapUrl[]
     */
    private function recipeCityUrls(): array
    {
        $stats = Recipe::approved()
            ->whereNotNull('recipe_city_id')
            ->groupBy('recipe_city_id')
            ->selectRaw('recipe_city_id, MAX(updated_at) as last_updated')
            ->pluck('last_updated', 'recipe_city_id');

        return RecipeCity::query()
            ->orderBy('id')
            ->get(['id', 'slug', 'updated_at'])
            ->filter(fn (RecipeCity $city) => $stats->has($city->id))
            ->map(fn (RecipeCity $city) => new SitemapUrl(
                '/recipes/cities/'.$city->slug,
                0.7,
                'weekly',
                $this->latestOf([$city->updated_at, $stats[$city->id]]),
            ))
            ->values()
            ->all();
    }

    /**
     * One entry per public approved recipe list containing at least one approved recipe.
     *
     * @return SitemapUrl[]
     */
    private function recipeListUrls(): array
    {
        $listLastmod = DB::table('recipe_list_items')
            ->join('recipes', 'recipes.id', '=', 'recipe_list_items.recipe_id')
            ->where('recipes.status', Recipe::STATUS_APPROVED)
            ->groupBy('recipe_list_items.recipe_list_id')
            ->selectRaw('recipe_list_items.recipe_list_id, MAX(recipes.updated_at) as last_updated')
            ->pluck('last_updated', 'recipe_list_items.recipe_list_id');

        return RecipeList::publicVisible()
            ->orderBy('id')
            ->get(['id', 'updated_at'])
            ->filter(fn (RecipeList $list) => $listLastmod->has($list->id))
            ->map(fn (RecipeList $list) => new SitemapUrl(
                '/recipes/lists/'.$list->id,
                0.6,
                'weekly',
                $this->latestOf([$list->updated_at, $listLastmod[$list->id]]),
            ))
            ->values()
            ->all();
    }

    /**
     * One entry per active contributor with at least one approved non-anonymous recipe.
     *
     * @return SitemapUrl[]
     */
    private function recipeAuthorUrls(): array
    {
        $authorStats = Recipe::approved()
            ->where('is_anonymous', false)
            ->whereNotNull('user_id')
            ->groupBy('user_id')
            ->selectRaw('user_id, MAX(updated_at) as last_updated')
            ->pluck('last_updated', 'user_id');

        if ($authorStats->isEmpty()) {
            return [];
        }

        return User::query()
            ->whereIn('id', $authorStats->keys()->all())
            ->whereNull('deleted_at')
            ->whereNull('purged_at')
            ->orderBy('id')
            ->get(['id', 'updated_at'])
            ->map(fn (User $user) => new SitemapUrl(
                '/recipes/authors/'.$user->id,
                0.5,
                'weekly',
                $this->latestOf([$user->updated_at, $authorStats[$user->id]]),
            ))
            ->values()
            ->all();
    }

    /**
     * A poll page renders its active candidates, so either the poll record or a
     * candidate edit can change it.
     */
    private function pollLastmod(Poll $poll): ?Carbon
    {
        return $this->latestOf([
            $poll->updated_at,
            Candidate::where('poll_id', $poll->id)->where('status', 'active')->max('updated_at'),
        ]);
    }

    /**
     * Leaderboards are rendered from daily_scores, so that table's newest write
     * for the poll is the page's real change time.
     */
    private function leaderboardLastmod(string $pollId): ?Carbon
    {
        return $this->latestOf([
            DB::table('daily_scores')->where('poll_id', $pollId)->max('updated_at'),
        ]);
    }

    /**
     * Newest of the given timestamps, ignoring absent ones. Callers mix raw
     * column values and Carbon instances, so everything is normalised here. An
     * unparseable value is dropped rather than allowed to fail the whole
     * sitemap over one bad row.
     */
    private function latestOf(array $timestamps): ?Carbon
    {
        $parsed = [];

        foreach (array_filter($timestamps) as $timestamp) {
            try {
                $parsed[] = Carbon::parse($timestamp);
            } catch (\Exception) {
                // Not a usable date; the page simply ships without a lastmod.
            }
        }

        return empty($parsed) ? null : max($parsed);
    }
}
