<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ChecksTransitScope;
use App\Http\Responses\Envelope;
use App\Models\RouteDraft;
use App\Models\User;
use App\Services\Transit\StudioDrafts;
use App\Services\Transit\TransitPresenter;
use App\Services\Transit\TransitRules;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TransitStudioController extends Controller
{
    use ChecksTransitScope;

    public function __construct(private readonly StudioDrafts $drafts) {}

    /**
     * List the authenticated user's own route drafts (newest first).
     */
    public function index(Request $request)
    {
        $user = $request->user();
        if (! $user) {
            abort(401, 'سجل الدخول للمتابعة');
        }

        $status = $request->query('status');
        $status = is_string($status) && in_array($status, TransitRules::DRAFT_STATUSES, true) ? $status : null;

        $drafts = $this->drafts->ownedBy($user->id, $status);

        return response()->json([
            'data' => $drafts,
        ]);
    }

    public function store(Request $request)
    {
        $user = $request->user();

        if ($user && $user->is_banned) {
            return response()->json(['message' => 'تم حظر حسابك من تقديم المسارات.'], 403);
        }

        // Linked-edit auth must run BEFORE creating the draft: otherwise an
        // anonymous POST with route_id leaves an orphan pending draft and no
        // unpublish, and could take routes offline at will.
        if ($request->filled('route_id') && ! $user) {
            abort(401, 'يلزم تسجيل الدخول لاقتراح تعديل على مسار منشور.');
        }

        $validated = $request->validate(TransitRules::studioDraft());

        $this->ensureStudioTransitCityAccess($request, $validated['city_id']);

        // A linked edit must target a route in the same city, otherwise the
        // draft would unpublish an unrelated live route on approve.
        if (! empty($validated['route_id'])) {
            $linked = $this->drafts->findRoute($validated['route_id']);
            if (! $linked || $linked->city_id !== $validated['city_id']) {
                abort(422, 'يجب أن ينتمي المسار المرتبط إلى المدينة نفسها.');
            }
        }

        $geojson = $this->checkedGeoJson($request->input('geojson'));

        $draft = $this->drafts->create([
            'user_id' => $user?->id,
            'city_id' => $validated['city_id'],
            'name_ar' => $validated['name_ar'],
            'name_en' => $validated['name_en'] ?? null,
            'price' => $validated['price'] ?? null,
            'color_index' => $validated['color_index'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'geojson' => $geojson,
            'route_id' => $validated['route_id'] ?? null,
        ]);

        // A transit editor's edit to a published route takes it off the map
        // until the edit is reviewed. A suggestion from anyone else leaves the
        // live route alone: otherwise any signed-in account could take every
        // route in a city offline by filing edits.
        if ($draft->route_id && $this->mayWithdrawLiveRoute($user, $draft->city_id)) {
            $this->drafts->withdrawLiveRoute($draft->route_id, $draft->id, $user?->id);
        }

        // fresh(): the row as stored, with every column and not only the ones
        // this request set.
        return $this->draftResponse($draft->fresh(), 201);
    }

    public function show(Request $request, $id)
    {
        $draft = $this->drafts->findForDetailOrFail($id);

        if (! $this->canEditDraft($request, $draft)) {
            abort(403, 'لا تملك صلاحية تنفيذ هذا الإجراء');
        }

        return $this->draftResponse($draft);
    }

    public function showForEdit(Request $request, $routeId, TransitPresenter $presenter)
    {
        if (! $request->user()) {
            abort(401, 'سجل الدخول للمتابعة');
        }

        $route = $this->drafts->findRouteOrFail($routeId);

        // A route off the public map is as unknown to a contributor here as it
        // is there. Editors of its governorate still open it to fix it.
        if ($route->status !== 'published' && ! $this->mayWithdrawLiveRoute($request->user(), $route->city_id)) {
            abort(404, 'الخط غير موجود.');
        }

        $this->ensureStudioTransitCityAccess($request, $route->city_id);

        $features = $presenter->editableFeatures($route);

        $payload = [
            'id' => $route->id,
            'route_id' => $route->id,
            'city_id' => $route->city_id,
            'name_ar' => $route->name_ar,
            'name_en' => $route->name_en,
            'price' => $route->price_new,
            'notes' => null,
            'geojson' => [
                'type' => 'FeatureCollection',
                'features' => $features,
            ],
            'status' => 'published',
            'user' => ['name' => ''],
            // Only these three columns were loaded; written out so the contract
            // documents what is sent, not the whole City model.
            'city' => $route->city === null ? null : [
                'id' => $route->city->id,
                'name_ar' => $route->city->name_ar,
                'name_en' => $route->city->name_en,
            ],
            'is_published_route' => true,
        ];

        return Envelope::make($payload);
    }

    public function update(Request $request, $id)
    {
        $user = $request->user();
        $draft = $this->drafts->findOrFail($id);

        if (! $this->canEditDraft($request, $draft)) {
            abort(403, 'لا تملك صلاحية تنفيذ هذا الإجراء');
        }

        $this->drafts->ensureOpenTo($user, $draft, $this->mayWithdrawLiveRoute($user, $draft->city_id));

        $validated = $request->validate(TransitRules::studioDraftUpdate());

        $updateData = [];
        if ($request->has('city_id')) {
            $this->ensureStudioTransitCityAccess($request, $validated['city_id']);
            $this->drafts->ensureCityKept($draft, $validated['city_id']);
            $updateData['city_id'] = $validated['city_id'];
        }
        if ($request->has('name_ar')) {
            $updateData['name_ar'] = $validated['name_ar'];
        }
        if ($request->has('name_en')) {
            $updateData['name_en'] = $validated['name_en'];
        }
        if ($request->has('price')) {
            $updateData['price'] = $validated['price'];
        }
        if ($request->has('color_index')) {
            $updateData['color_index'] = $validated['color_index'];
        }
        if ($request->has('notes')) {
            $updateData['notes'] = $validated['notes'];
        }
        if ($request->has('geojson')) {
            $updateData['geojson'] = $this->checkedGeoJson($request->input('geojson'));
        }

        // Any edit submission is a resubmission for review: the draft always goes
        // back to the pending queue (even when an admin edits someone else's draft
        // or an anonymous submission). If a transit editor's draft is linked to a
        // published route we also take that live route offline until review.
        if ($draft->status !== 'pending' || $draft->route_id) {
            $updateData['status'] = 'pending';
            $updateData['rejection_reason'] = null;
        }

        if ($draft->route_id && $this->mayWithdrawLiveRoute($user, $draft->city_id)) {
            $this->drafts->withdrawLiveRoute($draft->route_id, $draft->id, $user?->id);
        }

        $draft->update($updateData);

        return $this->draftResponse($draft);
    }

    /**
     * A draft as `data`.
     */
    private function draftResponse(RouteDraft $draft, int $status = 200): JsonResponse
    {
        return Envelope::make($draft, $status);
    }

    /**
     * The submitted GeoJSON, normalized, or a 422 naming what is wrong with
     * its geometry.
     */
    private function checkedGeoJson(mixed $geojson): mixed
    {
        $geojson = $this->normalizeGeoJson($geojson);

        $problem = is_array($geojson) ? TransitRules::geoJsonProblem($geojson) : null;
        if ($problem !== null) {
            abort(422, $problem);
        }

        return $geojson;
    }

    /**
     * Normalize incoming GeoJSON features so mobile/client quirks (such as
     * wrapping Point coordinates in an extra array `[[lng, lat]]` instead of
     * `[lng, lat]`) never corrupt MapLibre GL or MySQL ST_GeomFromGeoJSON.
     */
    private function normalizeGeoJson(mixed $geojson): mixed
    {
        if (! is_array($geojson) || ! is_array($geojson['features'] ?? null)) {
            return $geojson;
        }

        foreach ($geojson['features'] as &$feature) {
            if (! is_array($feature) || ! is_array($feature['geometry'] ?? null)) {
                continue;
            }

            $type = $feature['geometry']['type'] ?? null;
            $coords = $feature['geometry']['coordinates'] ?? null;

            if ($type === 'Point' && is_array($coords)) {
                while (isset($coords[0]) && is_array($coords[0])) {
                    $coords = $coords[0];
                }
                if (isset($coords[0], $coords[1]) && is_numeric($coords[0]) && is_numeric($coords[1])) {
                    $feature['geometry']['coordinates'] = [(float) $coords[0], (float) $coords[1]];
                }
            }
        }
        unset($feature);

        return $geojson;
    }

    private function canEditDraft(Request $request, RouteDraft $draft): bool
    {
        $user = $request->user();
        if (! $user) {
            return false;
        }

        // Governorate scope only kicks in for scoped transit staff. The rule
        // itself lives in ChecksTransitScope, next to the studio submit guard.
        $scopeAllowsCity = $this->canActInTransitCity($user, $draft->city_id);

        // Transit editors can edit anyone's draft, within their governorate
        // scope when they have one.
        if ($user->hasPermission(PermissionCatalogue::TRANSIT_EDIT_ROUTES)) {
            return $user->isSuperAdmin() || $scopeAllowsCity;
        }

        if ($draft->user_id !== null && $draft->user_id === $user->id) {
            return $scopeAllowsCity;
        }

        return false;
    }

    /**
     * Withdraw (delete) an own pending draft. Admins may withdraw any draft.
     * Only pending drafts can be withdrawn — approved/rejected rows are history.
     */
    public function destroy(Request $request, $id)
    {
        $draft = $this->drafts->findOrFail($id);

        if (! $this->canEditDraft($request, $draft)) {
            abort(403, 'لا تملك صلاحية تنفيذ هذا الإجراء');
        }

        $this->drafts->ensureOpenTo($request->user(), $draft, $this->mayWithdrawLiveRoute($request->user(), $draft->city_id));

        if ($draft->status !== 'pending') {
            abort(422, 'لا يمكن سحب إلا المسودة التي ما زالت قيد المراجعة.');
        }

        // The contributor holds no transit capability; canEditDraft() above is
        // the rule, so restoring a route it took offline is a trusted call made
        // on their behalf.
        $this->drafts->withdraw(Actor::system($request->user()), $draft);

        return Envelope::make(null);
    }

    /**
     * Whether submitting an edit may take the live route off the map.
     *
     * Only a transit editor acting within their governorate scope may: their
     * edit is as good as a status change they could make directly.
     */
    private function mayWithdrawLiveRoute(?User $user, ?string $cityId): bool
    {
        return $user instanceof User
            && $user->hasPermission(PermissionCatalogue::TRANSIT_EDIT_ROUTES)
            && ($user->isSuperAdmin() || $this->canActInTransitCity($user, $cityId));
    }
}
