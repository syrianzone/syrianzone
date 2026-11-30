<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\Place;
use App\Services\Governorates\GovernorateGeometry;
use App\Services\GuideLevelService;
use App\Services\Places\PlaceDirectory;
use App\Services\Places\PlaceGeocoder;
use App\Services\Places\PlaceGovernorates;
use App\Services\Places\PlaceHubService;
use App\Services\Places\PlaceIndexability;
use App\Services\Places\PlaceModerationService;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceRules;
use App\Services\Places\PlaceUrls;
use App\Support\Auth\Actor;
use App\Support\Facts;
use App\Support\Permissions\PermissionCatalogue;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Inertia\Inertia;

class PlaceController extends Controller
{
    public function renderIndex(
        Request $request,
        GovernorateGeometry $geometry,
        PlacePresenter $presenter,
        PlaceGovernorates $governorates,
        PlaceHubService $hubs,
        PlaceDirectory $directory,
    ) {
        $placeParam = $request->query('place');
        if (is_string($placeParam) && ctype_digit($placeParam)) {
            $shared = $directory->find((int) $placeParam);
            if ($shared !== null && $shared->merged_into_id !== null) {
                $target = $shared->resolveCanonicalTarget();
                if ($target !== null) {
                    // A map deep link stays a map deep link: open the surviving place.
                    $query = ['place' => $target->id] + $request->except('place');

                    return redirect('/mishwar?'.http_build_query($query), 301);
                }
            }
        }

        $govId = $request->query('gov');
        $initialBounds = null;
        if (is_string($govId) && $govId !== '' && Facts::governorate($govId) !== null) {
            $initialBounds = $geometry->latLngBounds($govId);
        }

        $paginator = $directory->latestApproved()
            ->through(fn ($p) => $presenter->publicListItem($p));

        $props = [
            'initialPlaces' => [
                'data' => $paginator->items(),
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'total' => $paginator->total(),
            ],
            'governorateHubs' => $this->indexableGovernorateHubs($governorates, $hubs),
        ];

        if ($initialBounds !== null) {
            $props['initialBounds'] = $initialBounds;
        }

        return Inertia::render('Places/Index', $props);
    }

    /**
     * Indexable Mishwar governorate hubs ordered by governorate sort_order.
     *
     * @return list<array{id: string, name_ar: string, count: int, url: string}>
     */
    private function indexableGovernorateHubs(PlaceGovernorates $governorates, PlaceHubService $hubs): array
    {
        $counts = array_count_values($governorates->map());
        if ($counts === []) {
            return [];
        }

        $minGov = $hubs->minGovernoratePlaces();
        $ordered = Facts::governorates();
        usort($ordered, fn (array $a, array $b) => ((int) $a['sort_order']) <=> ((int) $b['sort_order']));

        $result = [];
        foreach ($ordered as $gov) {
            $id = (string) $gov['id'];
            $count = $counts[$id] ?? 0;
            if ($count < $minGov) {
                continue;
            }

            $result[] = [
                'id' => $id,
                'name_ar' => (string) $gov['name_ar'],
                'count' => $count,
                'url' => '/mishwar/'.$id,
            ];
        }

        return $result;
    }

    public function renderShow(
        Request $request,
        string $place,
        GuideLevelService $levels,
        PlacePresenter $presenter,
        PlaceGovernorates $governorates,
        GovernorateGeometry $geometry,
        PlaceDirectory $directory,
    ) {
        $parsed = PlaceUrls::parse($place);
        if ($parsed === null) {
            abort(404);
        }

        [$id] = $parsed;
        $record = $directory->findForDetail($id);
        if ($record === null) {
            abort(404);
        }

        if ($record->merged_into_id !== null) {
            $target = $record->resolveCanonicalTarget();
            if ($target === null) {
                abort(404);
            }

            $url = $target->publicPath();
            $qs = $request->getQueryString();
            if ($qs !== null && $qs !== '') {
                $url .= '?'.$qs;
            }

            return redirect($url, 301);
        }

        if ($record->status !== 'approved') {
            abort(404);
        }

        $canonicalSlug = PlaceUrls::slug((string) $record->name);
        $expectedSegment = $record->id.($canonicalSlug === '' ? '' : '-'.$canonicalSlug);
        if (rawurldecode($place) !== $expectedSegment) {
            $target = $record->publicPath();
            $qs = $request->getQueryString();
            if ($qs !== null && $qs !== '') {
                $target .= '?'.$qs;
            }

            return redirect($target, 301);
        }

        SeoMeta::remember($request, 'place', $record);

        $govId = $governorates->forPlace($record);
        $govRow = $govId !== null ? Facts::governorate($govId) : null;
        $governorate = $govRow !== null ? [
            'id' => (string) $govRow['id'],
            'name_ar' => (string) $govRow['name_ar'],
        ] : null;

        $locator = $geometry->locatorForPlace((float) $record->lat, (float) $record->lng, $govId);

        $user = $request->user();
        $guide = $levels->forUser($record->user_id);
        $savedByMe = $user ? $record->saves()->where('user_id', $user->id)->exists() : false;

        return Inertia::render('Places/Show', [
            'place' => $presenter->publicDetail($record, $guide, $savedByMe),
            'governorate' => $governorate,
            'isThin' => PlaceIndexability::isThin($record),
            'isOwner' => $user !== null && (int) $user->id === (int) $record->user_id,
            'locator' => $locator,
            'nearby' => $directory->nearby((float) $record->lat, (float) $record->lng, 15.0, 6, excludeId: $record->id)
                ->map(fn (Place $p) => $presenter->publicListItem($p) + ['distance_m' => (int) $p->distance_m])
                ->all(),
        ]);
    }

    /**
     * Every approved place as map pins: a GeoJSON FeatureCollection.
     *
     * The body is the GeoJSON document itself (`{type, features}`, RFC 7946),
     * not the `{data}` envelope: map libraries read it as it is, and wrapping
     * it while the previous release still reads the bare keys would send
     * every pin twice.
     */
    public function mapData(Request $request, PlaceDirectory $directory)
    {
        // 60s of client-side staleness is accepted: moved or moderated pins may linger
        // one minute in browsers, same as approvals appearing; server cache busts instantly
        $response = response()->json($directory->mapGeoJson())->header('Cache-Control', 'public, max-age=60');
        // every caller gets the same pins, so one validator serves all: after the
        // minute a client revalidates and gets a 304 instead of the whole set again
        $response->setEtag(sha1((string) $response->getContent()));
        $response->isNotModified($request);

        return $response;
    }

    public function index(Request $request, PlacePresenter $presenter, PlaceRules $rules, PlaceDirectory $directory)
    {
        $validated = $request->validate($rules->listFilters());

        return Envelope::paginated($directory->search($validated)->through(fn ($p) => $presenter->publicListItem($p)));
    }

    /**
     * Named positions for a typed place name (Google Places text search,
     * proxied). An empty list when nothing matches or the lookup is not
     * available.
     */
    public function geocode(Request $request, PlaceRules $rules, PlaceGeocoder $geocoder)
    {
        $validated = $request->validate($rules->geocode());

        $response = Envelope::make($geocoder->suggest($validated['q']));

        // Only a remembered answer may sit in the browser for an hour: a
        // lookup that failed is asked again.
        if ($geocoder->remembers($validated['q'])) {
            $response->header('Cache-Control', 'public, max-age=3600');
        }

        return $response;
    }

    public function nearby(Request $request, PlacePresenter $presenter, PlaceRules $rules, PlaceDirectory $directory)
    {
        $validated = $request->validate($rules->nearby());

        $radiusKm = (float) ($validated['radius_km'] ?? Facts::places()['nearby']['radius_km_default']);
        $user = $request->user();
        // Only the requester's own pending places are included, or any account could
        // enumerate other users' unmoderated submissions that show deliberately 404s.
        $pendingOwnerId = $request->boolean('include_pending') && $user ? (int) $user->id : null;

        $places = $directory->nearby((float) $validated['lat'], (float) $validated['lng'], $radiusKm, 20, pendingOwnerId: $pendingOwnerId)
            ->map(fn ($p) => [...$presenter->publicListItem($p), 'distance_m' => (int) $p->distance_m])
            ->all();

        return Envelope::make($places);
    }

    public function show(Request $request, GuideLevelService $levels, PlacePresenter $presenter, PlaceDirectory $directory, int $id)
    {
        $place = $directory->findForDetailOrFail($id);
        $user = $request->user();

        if ($place->status !== 'approved') {
            // Owner, or staff with a places capability. User::hasAnyPermission()
            // already resolves superadmin, so no separate role check is needed.
            $canSee = $user && ($user->id === $place->user_id
                || $user->hasAnyPermission(PermissionCatalogue::forModule('places')));
            if (! $canSee) {
                return response()->json(['message' => 'العنصر غير موجود.'], 404);
            }
        }

        $guide = $levels->forUser($place->user_id);
        $savedByMe = $user ? $place->saves()->where('user_id', $user->id)->exists() : false;

        $detail = $presenter->publicDetail($place, $guide, $savedByMe);

        return Envelope::make($detail);
    }

    public function store(Request $request, PlaceRules $rules, PlaceModerationService $places)
    {
        if ($request->user()->is_banned) {
            return response()->json(['message' => 'تم حظر حسابك من المساهمة'], 403);
        }

        $validated = $request->validate($rules->store(), $rules->messages());

        $place = $places->submit($request->user()->id, $validated, $request->file('photos'));

        $result = ['id' => $place->id, 'status' => 'pending'];

        return Envelope::make($result, 201);
    }

    public function mine(Request $request, PlacePresenter $presenter, PlaceDirectory $directory)
    {
        $places = $directory->ownedBy($request->user()->id)
            ->through(fn ($p) => $presenter->ownerListItem($p));

        return Envelope::paginated($places);
    }

    public function updateLocation(Request $request, PlaceRules $rules, PlaceModerationService $places, PlaceDirectory $directory, int $id)
    {
        // Ownership scoping: strangers and unknown ids both get 404, no existence leak.
        $place = $directory->findOwnedOrFail($request->user()->id, $id);

        $validated = $request->validate($rules->location(), $rules->locationMessages());

        // Any moved pin re-enters the moderation queue, whatever its prior status.
        $places->returnToModeration(Actor::fromRequest($request), $place, ['lat' => $validated['lat'], 'lng' => $validated['lng']]);

        $result = ['id' => $place->id, 'lat' => $place->lat, 'lng' => $place->lng, 'status' => 'pending'];

        return Envelope::make($result);
    }

    public function updateDetails(Request $request, PlaceRules $rules, PlaceModerationService $places, PlaceDirectory $directory, int $id)
    {
        $place = $directory->findOwnedOrFail($request->user()->id, $id);

        $validated = $request->validate($rules->details(), $rules->messages());

        if ($validated === []) {
            return response()->json(['message' => 'لا توجد تعديلات'], 422);
        }

        // Edited content re-enters the moderation queue with any prior verdict cleared.
        $places->returnToModeration(Actor::fromRequest($request), $place, $validated);

        $result = [
            'id' => $place->id,
            'name' => $place->name,
            'category' => $place->category,
            'description' => $place->description,
            'status' => 'pending',
        ];

        return Envelope::make($result);
    }

    public function addPhoto(Request $request, PlaceRules $rules, PlaceModerationService $places, PlacePresenter $presenter, PlaceDirectory $directory, int $id)
    {
        $place = $directory->findOwnedOrFail($request->user()->id, $id);

        $request->validate($rules->photo(), $rules->messages());

        // The owner surface is the one that sends the place back to review.
        $photo = $places->addPhoto(Actor::fromRequest($request), $place->id, $request->file('photo'), reentersModeration: true);

        $result = [...$presenter->photo($photo), 'place_status' => 'pending'];

        return Envelope::make($result, 201);
    }

    public function deletePhoto(Request $request, PlaceModerationService $places, PlaceDirectory $directory, int $id)
    {
        $photo = $directory->findOwnedPhotoOrFail($request->user()->id, $id);

        $places->deletePhoto(Actor::fromRequest($request), $photo->id, reentersModeration: true);

        $result = ['id' => $photo->id, 'place_status' => 'pending'];

        return Envelope::make($result);
    }

    public function rotatePhoto(Request $request, PlaceModerationService $places, PlacePresenter $presenter, PlaceDirectory $directory, int $id)
    {
        $photo = $directory->findOwnedPhotoOrFail($request->user()->id, $id);

        // pixels only: approval status is deliberately KEPT
        $result = $presenter->photoUrls($places->rotatePhoto(Actor::fromRequest($request), $photo->id, withRecoveryHint: false));

        return Envelope::make($result);
    }

    public function destroy(Request $request, PlaceModerationService $places, PlaceDirectory $directory, int $id)
    {
        $place = $directory->findOwnedOrFail($request->user()->id, $id);

        $places->delete(Actor::fromRequest($request), $place->id);

        return response()->json(null, 204);
    }

    public function resubmit(Request $request, PlaceModerationService $places, PlaceDirectory $directory, int $id)
    {
        $place = $directory->findOwnedOrFail($request->user()->id, $id);

        if ($place->status !== 'rejected' || $place->merged_into_id !== null) {
            return response()->json(['message' => 'لا يمكن إعادة إرسال هذا المكان'], 400);
        }

        // nothing but the moderation state changes; photos and fields stay as-is
        $places->returnToModeration(Actor::fromRequest($request), $place);

        $result = ['id' => $place->id, 'status' => 'pending'];

        return Envelope::make($result);
    }
}
