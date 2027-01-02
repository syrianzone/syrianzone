<?php

namespace App\Services\Transit;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Transit\TransitActionException;
use App\Models\City;
use App\Models\Route;
use App\Models\RouteDraft;
use App\Models\TransitRouteLog;
use App\Services\Places\PlaceAuditService;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Transit moderation and route administration, transport-free.
 *
 * Extracted from TransitAdminController so the dashboard and the agent MCP
 * surface cannot drift. Scope checking stays with the callers: the controller
 * has a Request and the tools have an AgentContext, and both funnel into the
 * same User::hasPermissionInCity() rule underneath.
 *
 * SCOPE OF THIS SERVICE, DELIBERATELY
 *
 *   Covered: draft approval/rejection, route status, route field updates,
 *   moving a route between governorates, deleting a route, and the three
 *   listings. These are all either spatial-free or spatial only in a narrow,
 *   well-understood step, and they are covered by the test suite.
 *
 *   Deliberately NOT covered: combineRoutes() and splitRoute(). Those remain
 *   inline in the controller for now. They are the two most destructive
 *   operations in the module — each reads route geometry, computes coordinate
 *   surgery, creates new routes, disapproves the original and rewrites stop
 *   pivots — and neither has any test coverage, because the spatial SQL cannot
 *   run on the SQLite test database. Exposing them to an autonomous caller
 *   before they are covered and verified against MySQL would risk corrupting a
 *   live governorate map. See docs/modules/agent-mcp.md.
 */
class TransitAdminService
{
    /** Rounding a coordinate moves a stop by less than this. */
    private const SAME_STOP_M = 5;

    /**
     * Above these stored sizes a draft is listed without its geometry. Twice
     * what a new submission may be (TransitRules), since the database stores
     * JSON less compactly than it arrives.
     */
    private const LISTED_GEOJSON_BYTES = 2 * TransitRules::MAX_GEOJSON_BYTES;

    private const LISTED_NOTES_BYTES = 40000;

    public function __construct(
        private readonly TransitCache $cache,
        private readonly TransitPolicy $policy,
    ) {}

    /**
     * Pending and reviewed drafts, newest first.
     *
     * Bounded: the drafts table grows without limit, so a bare ->get() would
     * eventually take down the listing.
     *
     * A status filter belongs here, in the query. Applied to the returned
     * collection it runs after the limit, so "the pending drafts" silently
     * becomes "the pending ones among the newest N of any status".
     *
     * A draft stored before the size rules existed can be megabytes. Such a
     * row is listed without its geometry (`geojson` null) and with its notes
     * cut short, so a few of them cannot make the queue too large to open; a
     * reviewer can still see it is there and reject it.
     *
     * @param  array<int, string>|null  $allowedCities  Null means unrestricted.
     * @param  string|null  $status  Null means every status.
     * @return Collection<int, RouteDraft>
     */
    public function drafts(?array $allowedCities = null, int $limit = 500, ?string $status = null)
    {
        // The database measures the rows, so an oversized one is never loaded.
        // Use CAST(... AS CHAR), not AS TEXT: MySQL rejects AS TEXT with a
        // syntax error (1064) while both MySQL/MariaDB and SQLite accept CHAR.
        $page = RouteDraft::query()
            ->when($allowedCities !== null, fn ($q) => $q->whereIn('city_id', $allowedCities))
            ->when($status !== null, fn ($q) => $q->where('status', $status))
            ->orderBy('created_at', 'desc')
            ->limit($limit)
            ->toBase()
            ->selectRaw(
                'id, (COALESCE(LENGTH(CAST(geojson AS CHAR)), 0) > ? OR COALESCE(LENGTH(notes), 0) > ?) as oversized',
                [self::LISTED_GEOJSON_BYTES, self::LISTED_NOTES_BYTES],
            )
            ->get();

        $relations = ['user:id,name', 'city:id,name_ar,name_en', 'linkedRoute:id,name_ar,name_en'];
        $oversized = $page->filter(fn ($row) => (bool) $row->oversized)->pluck('id')->all();

        $drafts = RouteDraft::with($relations)->whereKey($page->pluck('id')->diff($oversized)->all())->get();

        if ($oversized !== []) {
            $columns = array_diff(Schema::getColumnListing('route_drafts'), ['geojson', 'notes']);

            $drafts = $drafts->concat(
                RouteDraft::with($relations)
                    ->whereKey($oversized)
                    ->select($columns)
                    ->selectRaw('SUBSTR(notes, 1, 2000) as notes')
                    ->get()
                    ->each(fn (RouteDraft $draft) => $draft->setAttribute('geojson', null))
            );
        }

        $order = $page->pluck('id')->flip();

        return $drafts->sortBy(fn (RouteDraft $draft) => $order[$draft->id])->values();
    }

    /**
     * @param  array<int, string>|null  $allowedCities
     * @param  string|null  $status  Null means every status.
     * @return Collection<int, Route>
     */
    public function routes(?array $allowedCities = null, ?string $status = null)
    {
        return Route::with(['city:id,name_ar,name_en'])
            ->withStopsCount()
            ->when($allowedCities !== null, fn ($q) => $q->whereIn('city_id', $allowedCities))
            ->when($status !== null, fn ($q) => $q->where('status', $status))
            ->get();
    }

    /**
     * @param  array<int, string>|null  $allowedCities
     * @param  string|null  $routeId  One route's history; filtered before the limit.
     * @return Collection<int, TransitRouteLog>
     */
    public function logs(?array $allowedCities = null, int $limit = 200, ?string $routeId = null)
    {
        return TransitRouteLog::with(['user:id,name'])
            ->when($routeId !== null, fn ($q) => $q->where('route_id', $routeId))
            ->when($allowedCities !== null, fn ($q) => $q->whereHas(
                'route',
                fn ($r) => $r->whereIn('city_id', $allowedCities)
            ))
            ->orderBy('created_at', 'desc')
            ->limit($limit)
            ->get();
    }

    public function findDraft(int $id): RouteDraft
    {
        return RouteDraft::with(['city:id,name_ar,name_en', 'user:id,name'])->findOrFail($id);
    }

    public function findRoute(string $id): Route
    {
        return Route::with('city:id,name_ar,name_en')->findOrFail($id);
    }

    /**
     * A route with no relations loaded: the row a write answers with.
     *
     * @throws ModelNotFoundException
     */
    public function routeOrFail(int|string $id): Route
    {
        return Route::findOrFail($id);
    }

    /**
     * A draft for review, optionally with the live route it edits.
     *
     * @throws ModelNotFoundException
     */
    public function draftOrFail(int|string $id, bool $withLinkedRoute = false): RouteDraft
    {
        return RouteDraft::when($withLinkedRoute, fn ($q) => $q->with('linkedRoute'))->findOrFail($id);
    }

    /** The governorate city a route belongs to, or null for an unknown route. */
    public function routeCityId(int|string|null $routeId): ?string
    {
        return $routeId === null ? null : Route::whereKey($routeId)->value('city_id');
    }

    /** A route's line as GeoJSON text, or null when it has no geometry. */
    public function routeGeometryJson(Route $route): ?string
    {
        return DB::table('route_geometries')->selectRaw('ST_AsGeoJSON(geometry) as geojson')->where('route_id', $route->id)->value('geojson');
    }

    /**
     * Approve a draft.
     *
     * Two shapes:
     *  - Linked (draft->route_id set): an edit suggestion for a live route.
     *    The route's metadata, geometry and stops are replaced, and the route is
     *    republished.
     *  - Original: a brand new route is created from the draft's geometry.
     *
     * A contributor's colour survives when the reviewer does not re-pick one.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws TransitActionException<400> draftNotPending
     */
    public function approveDraft(Actor $actor, RouteDraft $draft, ?int $colorIndex): Route
    {
        // A linked edit replaces a live route, so its governorate is checked too.
        $this->policy->authorizeIn($actor, TransitPolicy::APPROVE, ...$this->draftCities($draft));
        $actorId = $actor->id();

        return DB::transaction(function () use ($draft, $colorIndex, $actorId) {
            // Read under a row lock, not from the model the caller loaded: two
            // approvals of one draft (a double click) would otherwise both see
            // it pending and publish two routes.
            $status = RouteDraft::whereKey($draft->id)->lockForUpdate()->value('status') ?? $draft->status;

            if ($status !== 'pending') {
                throw TransitActionException::draftNotPending($status, (int) $draft->id);
            }

            $resolvedColor = $colorIndex ?? $draft->color_index;

            return $draft->route_id
                ? $this->approveLinkedDraft($draft, $resolvedColor, $actorId)
                : $this->approveNewDraft($draft, $resolvedColor, $actorId);
        });
    }

    /**
     * An edit to a route that is already live.
     *
     * TransitStudioController::unpublishLinkedRoute() takes the route off the
     * public map (status 'disapproved') the moment such a draft is submitted, so
     * the live map never shows stale data while the edit is in review. That
     * means the route is 'disapproved' by the time an admin opens the draft, and
     * approving has to put it back — otherwise accepting an edit would leave the
     * route permanently offline. rejectDraft() does the same restoration; both
     * paths must, or the route vanishes depending only on which button was hit.
     *
     * Only 'disapproved' is put back. A route an admin hid stays hidden: the
     * edit is applied to it, and showing it again is the admin's call.
     */
    protected function approveLinkedDraft(RouteDraft $draft, ?int $colorIndex, ?int $actorId): Route
    {
        return DB::transaction(function () use ($draft, $colorIndex, $actorId) {
            $route = Route::findOrFail($draft->route_id);

            $route->name_ar = $draft->name_ar;
            $route->name_en = $draft->name_en;
            // A suggestion that says nothing about the fare keeps the fare.
            if ($draft->price !== null) {
                $route->price_new = $draft->price;
            }

            if ($colorIndex !== null) {
                $route->color_index = (int) $colorIndex;
            }

            // Republish: the submitter took it offline, and this is the moment
            // the reviewed data is allowed to go live.
            if ($route->status === 'disapproved') {
                $route->status = 'published';
            }
            $route->save();

            $this->replaceGeometryFromDraft($route, $draft);
            $this->replaceStopsFromDraft($route, $draft);

            TransitRouteLog::create([
                'route_id' => $route->id,
                'action' => 'updated_via_draft',
                'description' => "تحديث الخط '{$route->name_ar}' بناءً على مساهمة #{$draft->id} من ".($draft->user->name ?? 'مجهول'),
                'user_id' => $actorId,
            ]);

            $draft->status = 'approved';
            $draft->save();

            $this->cache->forgetCity($draft->city_id);

            return $route;
        });
    }

    /**
     * A new route built from scratch out of the draft's GeoJSON.
     */
    protected function approveNewDraft(RouteDraft $draft, ?int $colorIndex, ?int $actorId): Route
    {
        return DB::transaction(function () use ($draft, $colorIndex) {
            $routeId = 'route-'.Str::slug($draft->city->name_en ?? $draft->city->name_ar).'-'.Str::uuid();

            $route = Route::create([
                'id' => $routeId,
                'city_id' => $draft->city_id,
                'name_ar' => $draft->name_ar,
                'name_en' => $draft->name_en,
                'color_index' => $colorIndex ?? 0,
                'price_old' => null,
                'price_new' => $draft->price,
                'status' => 'published',
            ]);

            $this->replaceGeometryFromDraft($route, $draft);
            $this->replaceStopsFromDraft($route, $draft);

            $draft->status = 'approved';
            $draft->save();

            $this->cache->forgetCity($draft->city_id);

            return $route;
        });
    }

    /**
     * Reject a draft, recording the reviewer's reason.
     *
     * A rejected linked-edit restores the route the submitter un-published, for
     * the same reason approveLinkedDraft() republishes it: the withdrawal was
     * temporary and the review is now over.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws TransitActionException<400> draftNotPending
     */
    public function rejectDraft(Actor $actor, RouteDraft $draft, ?string $reason): RouteDraft
    {
        $this->policy->authorizeIn($actor, TransitPolicy::REJECT, ...$this->draftCities($draft));
        $actorId = $actor->id();

        if ($draft->status !== 'pending') {
            throw TransitActionException::draftNotPending($draft->status, (int) $draft->id);
        }

        return DB::transaction(function () use ($draft, $reason, $actorId) {
            $draft->status = 'rejected';
            $draft->rejection_reason = $reason;
            $draft->save();

            if ($draft->route_id) {
                $this->restoreWithdrawnRoute($draft, $actorId);
            }

            return $draft;
        });
    }

    /**
     * Put a route back on the map when the edit that took it offline is
     * rejected or withdrawn.
     *
     * Only a route this draft withdrew is restored: the route must still be
     * off the map on behalf of this exact draft. A route an admin disapproved
     * for its own reasons, or one another pending edit withdrew, stays off the
     * map, or ending one suggestion's review could republish it.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function restoreLinkedRoute(Actor $actor, RouteDraft $draft): void
    {
        $this->policy->authorizeIn($actor, TransitPolicy::REJECT, ...$this->draftCities($draft));

        $this->restoreWithdrawnRoute($draft, $actor->id());
    }

    private function restoreWithdrawnRoute(RouteDraft $draft, ?int $actorId): void
    {
        $route = Route::find($draft->route_id);

        if ($route === null
            || $route->status !== 'disapproved'
            || (int) $route->withdrawn_for_draft_id !== (int) $draft->id) {
            return;
        }

        $route->status = 'published';
        $route->save();

        TransitRouteLog::create([
            'route_id' => $route->id,
            'action' => 'restored_after_reject',
            'description' => "إعادة نشر الخط '{$route->name_ar}' بعد رفض التعديلات (مساهمة #{$draft->id})",
            'user_id' => $actorId,
        ]);

        $this->cache->forgetCity($route->city_id);
    }

    /**
     * @param  'published'|'disapproved'|'hidden'  $status
     *
     * @throws ActionNotAllowed<403> missing
     * @throws TransitActionException<400> statusUnchanged
     */
    public function setRouteStatus(Actor $actor, Route $route, string $status): Route
    {
        $this->policy->authorizeIn($actor, TransitPolicy::EDIT_ROUTES, $route->city_id);
        $actorId = $actor->id();

        $oldStatus = $route->status;

        if ($oldStatus === $status) {
            throw TransitActionException::statusUnchanged($status, (string) $route->id);
        }

        return DB::transaction(function () use ($route, $status, $oldStatus, $actorId) {
            $route->status = $status;
            $route->save();

            TransitRouteLog::create([
                'route_id' => $route->id,
                'action' => $this->statusAction($status),
                'description' => $this->statusDescription($route, $oldStatus, $status),
                'user_id' => $actorId,
            ]);

            $this->cache->forgetCity($route->city_id);

            return $route;
        });
    }

    /**
     * Update the admin-editable fields of a route. Fields not present in
     * $data are left alone.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403> missing
     * @throws TransitActionException<422> noChanges
     */
    public function updateRoute(Actor $actor, Route $route, array $data): Route
    {
        $this->policy->authorizeIn($actor, TransitPolicy::EDIT_ROUTES, $route->city_id);
        $actorId = $actor->id();

        $fields = array_intersect_key($data, array_flip([
            'name_ar', 'name_en', 'color_index', 'price_new', 'price_old',
        ]));

        if ($fields === []) {
            throw TransitActionException::noChanges();
        }

        $oldNameAr = $route->name_ar;
        $route->fill($fields);
        $route->save();

        $this->logAdminEdit($route, $fields, $oldNameAr, $actorId);

        $this->cache->forgetCity($route->city_id);

        return $route;
    }

    /**
     * Move a route to another governorate, carrying its stops along.
     *
     * A stop that belongs to no other route is simply re-pointed at the new
     * governorate. A stop still shared with a route left behind has to be
     * copied, because the other route's copy must keep its original city. This
     * is the one spatial read in this service.
     *
     * @throws ActionNotAllowed<403> missing
     * @throws TransitActionException<400> sameCity
     */
    public function moveRoute(Actor $actor, Route $route, string $targetCityId): Route
    {
        // Moving needs the capability where the route is and where it goes.
        $this->policy->authorizeIn($actor, TransitPolicy::EDIT_ROUTES, $route->city_id, $targetCityId);
        $actorId = $actor->id();

        $oldCityId = $route->city_id;

        if ($oldCityId === $targetCityId) {
            throw TransitActionException::sameCity($oldCityId, (string) $route->id);
        }

        $oldCityName = $this->cityName($oldCityId);
        $newCityName = $this->cityName($targetCityId);

        return DB::transaction(function () use ($route, $targetCityId, $oldCityId, $oldCityName, $newCityName, $actorId) {
            $stops = $route->stops()->orderBy('pivot_order')->get();

            foreach ($stops as $stop) {
                $sharedWithOthers = DB::table('route_stop')
                    ->where('stop_id', $stop->id)
                    ->where('route_id', '!=', $route->id)
                    ->exists();

                if (! $sharedWithOthers) {
                    $stop->city_id = $targetCityId;
                    $stop->save();

                    continue;
                }

                // Cities of one map share their stops, so this one is already
                // where the route is going.
                if (in_array($stop->city_id, City::mapGroup($targetCityId), true)) {
                    continue;
                }

                $newStopId = 'stop-'.Str::slug($targetCityId).'-'.Str::uuid();

                $geometry = DB::table('stops')
                    ->selectRaw('ST_AsGeoJSON(geometry) as geojson')
                    ->where('id', $stop->id)
                    ->value('geojson');

                DB::statement(
                    'INSERT INTO stops (id, city_id, name_ar, name_ar_fold, geometry, created_at, updated_at) VALUES (?, ?, ?, ?, ST_GeomFromGeoJSON(?), ?, ?)',
                    [$newStopId, $targetCityId, $stop->name_ar, ArabicSearch::fold((string) $stop->name_ar), $geometry, now(), now()]
                );

                DB::table('route_stop')
                    ->where('route_id', $route->id)
                    ->where('stop_id', $stop->id)
                    ->update(['stop_id' => $newStopId, 'updated_at' => now()]);
            }

            $route->city_id = $targetCityId;
            $route->save();

            TransitRouteLog::create([
                'route_id' => $route->id,
                'action' => 'moved',
                'description' => "نقل الخط '{$route->name_ar}' من مدينة '{$oldCityName}' إلى مدينة '{$newCityName}'",
                'user_id' => $actorId,
            ]);

            $this->cache->forgetCities($oldCityId, $targetCityId);

            return $route;
        });
    }

    /**
     * Delete a route, its geometry and its pivot rows, plus any stop left
     * belonging to no route at all.
     *
     * @return int Number of orphaned stops removed.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function destroyRoute(Actor $actor, Route $route): int
    {
        $this->policy->authorizeIn($actor, TransitPolicy::DELETE_ROUTES, $route->city_id);
        $actorId = $actor->id();

        $cityId = $route->city_id;
        $nameAr = $route->name_ar;

        $stopIds = DB::table('route_stop')->where('route_id', $route->id)->pluck('stop_id')->all();

        return DB::transaction(function () use ($route, $stopIds, $cityId, $nameAr, $actorId) {
            DB::table('route_stop')->where('route_id', $route->id)->delete();
            DB::table('route_geometries')->where('route_id', $route->id)->delete();
            $route->delete();

            $orphansRemoved = $this->pruneOrphanStops($stopIds);

            TransitRouteLog::create([
                'route_id' => $route->id,
                'action' => 'deleted',
                'description' => "حذف الخط '{$nameAr}'",
                'user_id' => $actorId,
            ]);

            $this->cache->forgetCity($cityId);

            return $orphansRemoved;
        });
    }

    /**
     * Drop stops that no longer appear in any route_stop row.
     *
     * @param  array<int, string>  $stopIds
     */
    protected function pruneOrphanStops(array $stopIds): int
    {
        if ($stopIds === []) {
            return 0;
        }

        $stillUsed = DB::table('route_stop')->whereIn('stop_id', $stopIds)->pluck('stop_id')->all();
        $orphans = array_values(array_diff($stopIds, $stillUsed));

        if ($orphans === []) {
            return 0;
        }

        return DB::table('stops')->whereIn('id', $orphans)->delete();
    }

    /**
     * Replace a route's single geometry row with the line carried by the draft.
     * A draft with no line feature leaves the route with no geometry, which is
     * what the reviewer would see in the editor.
     */
    protected function replaceGeometryFromDraft(Route $route, RouteDraft $draft): void
    {
        [$line] = $this->splitDraftFeatures($draft->geojson ?? []);

        DB::table('route_geometries')->where('route_id', $route->id)->delete();

        if ($line === null) {
            return;
        }

        DB::statement(
            'INSERT INTO route_geometries (route_id, geometry, created_at, updated_at) VALUES (?, ST_GeomFromGeoJSON(?), ?, ?)',
            [$route->id, json_encode($line), now(), now()]
        );
    }

    /**
     * Replace a route's stops with the points carried by the draft, and remove
     * the previous stops that nothing else references any more.
     *
     * A point may name an existing stop (`properties.stopId`). It is attached
     * instead of copied, so lines that meet at a stop share one record.
     */
    protected function replaceStopsFromDraft(Route $route, RouteDraft $draft): void
    {
        [, $stopFeatures] = $this->splitDraftFeatures($draft->geojson ?? []);

        $previousStopIds = DB::table('route_stop')->where('route_id', $route->id)->pluck('stop_id')->all();

        DB::table('route_stop')->where('route_id', $route->id)->delete();

        $order = 1;
        $citySlug = Str::slug($draft->city->name_en ?? $draft->city->name_ar);
        $existing = $this->namedStops($stopFeatures, $draft->city_id);

        foreach ($stopFeatures as $stopFeature) {
            $nameAr = trim($stopFeature['properties']['nameAr'] ?? '') ?: ('محطة '.$order);
            $named = $existing[$this->namedStopId($stopFeature)] ?? null;
            $stopId = $named !== null && $this->isSameStop($named, $nameAr, $stopFeature['geometry']['coordinates']) ? $named->id : null;

            if ($stopId === null) {
                $stopId = 'stop-'.$citySlug.'-'.Str::uuid();
                DB::statement(
                    'INSERT INTO stops (id, city_id, name_ar, name_ar_fold, geometry, created_at, updated_at) VALUES (?, ?, ?, ?, ST_GeomFromGeoJSON(?), ?, ?)',
                    [$stopId, $draft->city_id, $nameAr, ArabicSearch::fold($nameAr), json_encode($stopFeature['geometry']), now(), now()]
                );
            }

            DB::table('route_stop')->insert([
                'route_id' => $route->id,
                'stop_id' => $stopId,
                'order' => $order++,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        $this->pruneOrphanStops($previousStopIds);
    }

    /** @param  array<string, mixed>  $feature */
    private function namedStopId(array $feature): string
    {
        $id = $feature['properties']['stopId'] ?? null;

        return is_string($id) ? $id : '';
    }

    /**
     * The stops the draft's points name, by id. Only those on the draft's own
     * map: a contributor writes these ids, so one from elsewhere is ignored.
     *
     * @param  array<int, array<string, mixed>>  $stopFeatures
     * @return array<string, object{id: string, name_ar: string, geojson: string|null}>
     */
    private function namedStops(array $stopFeatures, string $cityId): array
    {
        $ids = array_values(array_unique(array_filter(array_map($this->namedStopId(...), $stopFeatures))));
        if ($ids === []) {
            return [];
        }

        return DB::table('stops')
            ->whereIn('id', $ids)
            ->whereIn('city_id', City::mapGroup($cityId))
            ->select('id', 'name_ar')
            ->selectRaw('ST_AsGeoJSON(geometry) as geojson')
            ->get()
            ->keyBy('id')
            ->all();
    }

    /**
     * Whether a named stop is still what the reviewer saw: the point's own name
     * and place. Attaching never edits the stop, so a point that was renamed or
     * moved becomes a stop of its own.
     *
     * @param  object{id: string, name_ar: string, geojson: string|null}  $stop
     * @param  array{0: float, 1: float}  $at
     */
    private function isSameStop(object $stop, string $nameAr, array $at): bool
    {
        $where = json_decode((string) $stop->geojson, true)['coordinates'] ?? null;

        return is_array($where)
            && ArabicSearch::fold((string) $stop->name_ar) === ArabicSearch::fold($nameAr)
            && PlaceAuditService::haversineKm($where[1], $where[0], $at[1], $at[0]) * 1000 <= self::SAME_STOP_M;
    }

    /**
     * Split a draft's GeoJSON feature collection into its line geometry and its
     * point features.
     *
     * @param  array<string, mixed>  $geojson
     * @return array{0: array<string, mixed>|null, 1: array<int, array<string, mixed>>}
     */
    protected function splitDraftFeatures(array $geojson): array
    {
        $line = null;
        $stops = [];

        foreach ($geojson['features'] ?? [] as $feature) {
            if (! is_array($feature)) {
                continue;
            }

            $type = $feature['geometry']['type'] ?? null;

            if ($type === 'LineString' || $type === 'MultiLineString') {
                $line = $feature['geometry'];
            } elseif ($type === 'Point') {
                $coords = $feature['geometry']['coordinates'] ?? null;
                if (is_array($coords)) {
                    while (isset($coords[0]) && is_array($coords[0])) {
                        $coords = $coords[0];
                    }
                    if (isset($coords[0], $coords[1]) && is_numeric($coords[0]) && is_numeric($coords[1])) {
                        $feature['geometry']['coordinates'] = [(float) $coords[0], (float) $coords[1]];
                        $stops[] = $feature;
                    }
                }
            }
        }

        return [$line, $stops];
    }

    protected function cityName(string $cityId): string
    {
        return DB::table('cities')->where('id', $cityId)->value('name_ar') ?? $cityId;
    }

    protected function statusAction(string $status): string
    {
        return match ($status) {
            'published' => 'restored',
            'disapproved' => 'disapproved',
            'hidden' => 'hidden',
            default => 'updated_status',
        };
    }

    protected function statusDescription(Route $route, string $oldStatus, string $newStatus): string
    {
        return sprintf(
            "تغيير حالة الخط '%s' من '%s' إلى '%s'",
            $route->name_ar,
            TransitRules::STATUS_LABELS[$oldStatus] ?? $oldStatus,
            TransitRules::STATUS_LABELS[$newStatus] ?? $newStatus,
        );
    }

    /**
     * The audit-log write for a direct field edit is best-effort: losing a log
     * line must not fail an edit that already committed, and the controller has
     * always behaved this way.
     *
     * @param  array<string, mixed>  $fields
     */
    protected function logAdminEdit(Route $route, array $fields, ?string $oldNameAr, ?int $actorId): void
    {
        $changes = [];

        if (array_key_exists('name_ar', $fields)) {
            $changes[] = "الاسم من '{$oldNameAr}' إلى '{$fields['name_ar']}'";
        }
        if (array_key_exists('name_en', $fields)) {
            $changes[] = 'الاسم الإنجليزي';
        }
        if (array_key_exists('color_index', $fields)) {
            $changes[] = 'لون المسار';
        }
        if (array_key_exists('price_new', $fields)) {
            $changes[] = "التعرفة إلى '{$fields['price_new']}'";
        }

        try {
            TransitRouteLog::create([
                'route_id' => (string) $route->id,
                'action' => 'admin_updated',
                'description' => "تعديل مباشر للخط '{$route->name_ar}': ".($changes === [] ? 'تحديث البيانات' : implode(', ', $changes)),
                'user_id' => $actorId,
            ]);
        } catch (\Exception $e) {
            report($e);
        }
    }

    /**
     * The governorates a draft touches: its own, and for a linked edit the
     * live route's, read from the database rather than trusted from input.
     *
     * @return list<string|null>
     */
    private function draftCities(RouteDraft $draft): array
    {
        if ($draft->route_id === null) {
            return [$draft->city_id];
        }

        return [$draft->city_id, Route::whereKey($draft->route_id)->value('city_id')];
    }
}
