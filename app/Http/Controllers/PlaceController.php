<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\Place;
use App\Models\PlacePhoto;
use App\Services\Governorates\GovernorateGeometry;
use App\Services\GuideLevelService;
use App\Services\PlaceImageService;
use App\Services\Places\PlaceGovernorates;
use App\Services\Places\PlaceHubService;
use App\Services\Places\PlaceIndexability;
use App\Services\Places\PlaceModerationService;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceRules;
use App\Services\Places\PlaceUrls;
use App\Support\ArabicSearch;
use App\Support\Facts;
use App\Support\Permissions\PermissionCatalogue;
use App\Support\Seo\SeoMeta;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Inertia\Inertia;

class PlaceController extends Controller
{
  // List shapes only read the first thumb, so only the cover photo (lowest sort)
  // of each place is loaded, and only the columns thumb_url needs. A place can
  // carry up to ten photos; the map alone was pulling every one of them.
  public static function thumbPhotos(): array
  {
    // updated_at feeds the cache-busting ?v= in thumb_url
    return ['photos' => fn ($q) => $q
      ->select('id', 'place_id', 'thumb_path', 'sort', 'updated_at')
      ->whereRaw('place_photos.sort = (select min(cover.sort) from place_photos as cover where cover.place_id = place_photos.place_id)')];
  }

  public function renderIndex(
    Request $request,
    GovernorateGeometry $geometry,
    PlacePresenter $presenter,
    PlaceGovernorates $governorates,
    PlaceHubService $hubs,
  ) {
    $placeParam = $request->query('place');
    if (is_string($placeParam) && ctype_digit($placeParam)) {
      $shared = Place::find((int) $placeParam);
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

    $paginator = Place::where('status', 'approved')
      ->with(self::thumbPhotos())
      ->latest()
      ->paginate(20)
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
  ) {
    $parsed = PlaceUrls::parse($place);
    if ($parsed === null) {
      abort(404);
    }

    [$id] = $parsed;
    $record = Place::with(['user', 'photos'])->find($id);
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
      'nearby' => $this->nearbyApprovedPlaces($record, $presenter),
    ]);
  }

  /**
   * Up to `$limit` nearest approved places within `$radiusKm` km, excluding `$record`.
   *
   * @return list<array<string, mixed>>
   */
  private function nearbyApprovedPlaces(Place $record, PlacePresenter $presenter, float $radiusKm = 15.0, int $limit = 6): array
  {
    $lat = (float) $record->lat;
    $lng = (float) $record->lng;
    $latDelta = $radiusKm / 111.045;
    $lngDelta = $radiusKm / (111.045 * max(cos(deg2rad($lat)), 0.01));
    $radiusM = $radiusKm * 1000;

    return Place::where('status', 'approved')
      ->where('id', '!=', $record->id)
      ->whereBetween('lat', [$lat - $latDelta, $lat + $latDelta])
      ->whereBetween('lng', [$lng - $lngDelta, $lng + $lngDelta])
      ->with(self::thumbPhotos())
      ->get()
      ->map(function (Place $p) use ($lat, $lng) {
        $dLat = deg2rad($p->lat - $lat);
        $dLng = deg2rad($p->lng - $lng);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat)) * cos(deg2rad($p->lat)) * sin($dLng / 2) ** 2;
        $p->distance_m = (int) round(6371000 * 2 * asin(sqrt($a)));

        return $p;
      })
      ->filter(fn (Place $p) => $p->distance_m <= $radiusM)
      ->sortBy('distance_m')
      ->take($limit)
      ->values()
      ->map(fn (Place $p) => $presenter->publicListItem($p) + ['distance_m' => $p->distance_m])
      ->all();
  }

  public function mapData()
  {
    $geojson = Cache::remember(PlaceModerationService::MAP_CACHE_KEY, 300, function () {
      // Every approved place is a pin, so this is the largest read in the
      // module and it is rebuilt after any moderation or photo change. Plain
      // rows instead of a model per place and per photo, with only the pin's
      // columns (no description, no moderation fields) and only the cover.
      $covers = DB::table('place_photos')
        ->join('places', 'places.id', '=', 'place_photos.place_id')
        ->where('places.status', 'approved')
        ->whereRaw('place_photos.sort = (select min(cover.sort) from place_photos as cover where cover.place_id = place_photos.place_id)')
        ->orderBy('place_photos.id')
        ->get(['place_photos.place_id', 'place_photos.thumb_path', 'place_photos.updated_at']);

      $timezone = new \DateTimeZone(config('app.timezone'));
      $thumbs = [];
      foreach ($covers as $cover) {
        // first row wins when two photos share the lowest sort, as before
        $thumbs[$cover->place_id] ??= PlacePhoto::versionedUrlFor(
          $cover->thumb_path,
          $cover->updated_at ? (new \DateTimeImmutable($cover->updated_at, $timezone))->getTimestamp() : null,
        );
      }

      $features = [];
      $places = DB::table('places')->where('status', 'approved')->orderBy('id')
        ->get(['id', 'name', 'category', 'lat', 'lng', 'user_id']);
      foreach ($places as $p) {
        $features[] = [
          'type' => 'Feature',
          'geometry' => ['type' => 'Point', 'coordinates' => [(float) $p->lng, (float) $p->lat]],
          'properties' => [
            'id' => (int) $p->id,
            'name' => $p->name,
            'category' => $p->category,
            // user_id lets the client filter pins to one guide without a per-user cache
            'user_id' => (int) $p->user_id,
            'thumb_url' => $thumbs[$p->id] ?? null,
          ],
        ];
      }

      return ['type' => 'FeatureCollection', 'features' => $features];
    });

    // 60s of client-side staleness is accepted: moved or moderated pins may linger
    // one minute in browsers, same as approvals appearing; server cache busts instantly
    return response()->json($geojson)->header('Cache-Control', 'public, max-age=60');
  }

  public function index(Request $request, PlacePresenter $presenter, PlaceRules $rules)
  {
    $validated = $request->validate($rules->listFilters());

    $query = Place::where('status', 'approved')->with(self::thumbPhotos());

    if (!empty($validated['user_id'])) {
      $query->where('user_id', $validated['user_id']);
    }

    if (!empty($validated['category'])) {
      $query->where('category', $validated['category']);
    }
    if (!empty($validated['q'])) {
      $q = $validated['q'];
      // Places are named and described in Arabic: both sides fold, so «احمد»
      // finds «أحمد» and «صلاه» finds «صلاة».
      $needle = ArabicSearch::fold($q);
      if ($needle === '') {
        $needle = $q;
      }
      $query->where(fn ($w) => $w->where('name_fold', 'LIKE', "%{$needle}%")->orWhere('description_fold', 'LIKE', "%{$needle}%"));
    }
    if (($validated['sort'] ?? 'newest') === 'popular') {
      $query->orderByDesc('saves_count')->latest();
    } else {
      $query->latest();
    }

    return Envelope::paginated($query->paginate(20)->through(fn ($p) => $presenter->publicListItem($p)));
  }

  // Google Places text search, proxied so the key stays server side. Results are
  // biased to the same Syria box the submit form enforces and cached per query.
  public function geocode(Request $request, PlaceRules $rules)
  {
    $validated = $request->validate($rules->geocode());
    $key = config('services.google_places.key');
    if (!$key) {
      return Envelope::make([], legacy: ['suggestions' => []]);
    }

    $cacheKey = 'places:geo:' . md5($validated['q']);
    $suggestions = Cache::get($cacheKey);
    if ($suggestions === null) {
      try {
        $response = Http::timeout(5)
          ->withHeaders([
            'X-Goog-Api-Key' => $key,
            'X-Goog-FieldMask' => 'places.displayName,places.formattedAddress,places.location',
          ])
          ->post('https://places.googleapis.com/v1/places:searchText', [
            'textQuery' => $validated['q'],
            'languageCode' => 'ar',
            'regionCode' => Facts::syria()['country_code'],
            'locationBias' => ['rectangle' => [
              'low' => ['latitude' => (float) PlaceRules::latMin(), 'longitude' => (float) PlaceRules::lngMin()],
              'high' => ['latitude' => (float) PlaceRules::latMax(), 'longitude' => (float) PlaceRules::lngMax()],
            ]],
            'maxResultCount' => 5,
          ]);
      } catch (\Throwable $e) {
        return Envelope::make([], legacy: ['suggestions' => []]);
      }
      if (!$response->successful()) {
        // failures are not cached so a transient error does not stick for a day
        return Envelope::make([], legacy: ['suggestions' => []]);
      }
      // Keep only results with a name and a position, then type each field:
      // Google's coordinates are numbers, and the contract says so.
      $suggestions = collect($response->json('places') ?? [])
        ->filter(fn ($p) => ($p['displayName']['text'] ?? '') !== ''
          && isset($p['location']['latitude'], $p['location']['longitude']))
        ->map(fn ($p) => [
          'name' => (string) $p['displayName']['text'],
          'address' => (string) ($p['formattedAddress'] ?? ''),
          'lat' => (float) $p['location']['latitude'],
          'lng' => (float) $p['location']['longitude'],
        ])
        ->values()
        ->all();
      Cache::put($cacheKey, $suggestions, 86400);
    }

    return Envelope::make($suggestions, legacy: ['suggestions' => $suggestions])->header('Cache-Control', 'public, max-age=3600');
  }

  public function nearby(Request $request, PlacePresenter $presenter, PlaceRules $rules)
  {
    $validated = $request->validate($rules->nearby());

    $lat = (float) $validated['lat'];
    $lng = (float) $validated['lng'];
    $radiusKm = (float) ($validated['radius_km'] ?? Facts::places()['nearby']['radius_km_default']);
    $user = $request->user();
    // Only the requester's own pending places are included, or any account could
    // enumerate other users' unmoderated submissions that show deliberately 404s.
    $includePending = $request->boolean('include_pending') && $user;

    $latDelta = $radiusKm / 111.045;
    $lngDelta = $radiusKm / (111.045 * max(cos(deg2rad($lat)), 0.01));

    $candidates = Place::where(function ($q) use ($includePending, $user) {
        $q->where('status', 'approved');
        if ($includePending) {
          $q->orWhere(fn ($own) => $own->where('status', 'pending')->where('user_id', $user->id));
        }
      })
      ->whereBetween('lat', [$lat - $latDelta, $lat + $latDelta])
      ->whereBetween('lng', [$lng - $lngDelta, $lng + $lngDelta])
      ->with(self::thumbPhotos())
      ->get();

    $radiusM = $radiusKm * 1000;
    $places = $candidates
      ->map(function ($p) use ($lat, $lng) {
        $dLat = deg2rad($p->lat - $lat);
        $dLng = deg2rad($p->lng - $lng);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat)) * cos(deg2rad($p->lat)) * sin($dLng / 2) ** 2;
        $p->distance_m = (int) round(6371000 * 2 * asin(sqrt($a)));
        return $p;
      })
      ->filter(fn ($p) => $p->distance_m <= $radiusM)
      ->sortBy('distance_m')
      ->take(20)
      ->values()
      ->map(fn ($p) => [...$presenter->publicListItem($p), 'distance_m' => $p->distance_m])
      ->all();

    return Envelope::make($places, legacy: ['places' => $places]);
  }

  public function show(Request $request, GuideLevelService $levels, PlacePresenter $presenter, int $id)
  {
    $place = Place::with(['user', 'photos'])->findOrFail($id);
    $user = $request->user();

    if ($place->status !== 'approved') {
      // Owner, or staff with a places capability. User::hasAnyPermission()
      // already resolves superadmin, so no separate role check is needed.
      $canSee = $user && ($user->id === $place->user_id
          || $user->hasAnyPermission(PermissionCatalogue::forModule('places')));
      if (!$canSee) {
        return response()->json(['message' => 'العنصر غير موجود.'], 404);
      }
    }

    $guide = $levels->forUser($place->user_id);
    $savedByMe = $user ? $place->saves()->where('user_id', $user->id)->exists() : false;

    $detail = $presenter->publicDetail($place, $guide, $savedByMe);

    return Envelope::make($detail, legacy: $detail);
  }

  public function store(Request $request, PlaceImageService $images, PlaceRules $rules)
  {
    if ($request->user()->is_banned) {
      return response()->json(['message' => 'تم حظر حسابك من المساهمة'], 403);
    }

    $validated = $request->validate($rules->store(), $rules->messages());

    $stored = [];
    try {
      $place = DB::transaction(function () use ($request, $validated, $images, &$stored) {
        $place = Place::create([
          'user_id' => $request->user()->id,
          'name' => $validated['name'],
          'category' => $validated['category'],
          'description' => $validated['description'],
          'lat' => $validated['lat'],
          'lng' => $validated['lng'],
          'status' => 'pending',
        ]);
        foreach ($request->file('photos') as $sort => $file) {
          $stored[] = $images->store($file, $place->id, $sort);
        }
        return $place;
      });
    } catch (\Throwable $e) {
      // rollback erases the rows but not the disk: drop earlier photos' files too
      foreach ($stored as $photo) {
        $images->deleteFiles($photo);
      }
      throw $e;
    }

    $result = ['id' => $place->id, 'status' => 'pending'];

    return Envelope::make($result, 201, legacy: $result);
  }

  public function mine(Request $request, PlacePresenter $presenter)
  {
    $places = Place::where('user_id', $request->user()->id)
      ->with(self::thumbPhotos())
      ->latest()
      ->paginate(20)
      ->through(fn ($p) => $presenter->ownerListItem($p));

    return Envelope::paginated($places);
  }

  public function updateLocation(Request $request, PlaceRules $rules, PlaceModerationService $places, int $id)
  {
    // Ownership scoping: strangers and unknown ids both get 404, no existence leak.
    $place = Place::where('user_id', $request->user()->id)->findOrFail($id);

    $validated = $request->validate($rules->location(), $rules->locationMessages());

    // Any moved pin re-enters the moderation queue, whatever its prior status.
    $places->returnToModeration(Actor::fromRequest($request), $place, ['lat' => $validated['lat'], 'lng' => $validated['lng']]);

    $result = ['id' => $place->id, 'lat' => $place->lat, 'lng' => $place->lng, 'status' => 'pending'];

    return Envelope::make($result, legacy: $result);
  }

  public function updateDetails(Request $request, PlaceRules $rules, PlaceModerationService $places, int $id)
  {
    $place = Place::where('user_id', $request->user()->id)->findOrFail($id);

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

    return Envelope::make($result, legacy: $result);
  }

  public function addPhoto(Request $request, PlaceRules $rules, PlaceModerationService $places, PlacePresenter $presenter, int $id)
  {
    $place = Place::where('user_id', $request->user()->id)->findOrFail($id);

    $request->validate($rules->photo(), $rules->messages());

    // The owner surface is the one that sends the place back to review.
    $photo = $places->addPhoto(Actor::fromRequest($request), $place->id, $request->file('photo'), reentersModeration: true);

    $result = [...$presenter->photo($photo), 'place_status' => 'pending'];

    return Envelope::make($result, 201, legacy: $result);
  }

  public function deletePhoto(Request $request, PlaceModerationService $places, int $id)
  {
    $photo = PlacePhoto::whereHas('place', fn ($q) => $q->where('user_id', $request->user()->id))->findOrFail($id);

    $places->deletePhoto(Actor::fromRequest($request), $photo->id, reentersModeration: true);

    $result = ['id' => $photo->id, 'place_status' => 'pending'];

    return Envelope::make($result, legacy: $result);
  }

  public function rotatePhoto(Request $request, PlaceModerationService $places, PlacePresenter $presenter, int $id)
  {
    $photo = PlacePhoto::whereHas('place', fn ($q) => $q->where('user_id', $request->user()->id))->findOrFail($id);

    // pixels only: approval status is deliberately KEPT
    $result = $presenter->photoUrls($places->rotatePhoto(Actor::fromRequest($request), $photo->id, withRecoveryHint: false));

    return Envelope::make($result, legacy: $result);
  }

  public function destroy(Request $request, PlaceModerationService $places, int $id)
  {
    $place = Place::where('user_id', $request->user()->id)->findOrFail($id);

    $places->delete(Actor::fromRequest($request), $place->id);

    return response()->json(null, 204);
  }

  public function resubmit(Request $request, PlaceModerationService $places, int $id)
  {
    $place = Place::where('user_id', $request->user()->id)->findOrFail($id);

    if ($place->status !== 'rejected' || $place->merged_into_id !== null) {
      return response()->json(['message' => 'لا يمكن إعادة إرسال هذا المكان'], 400);
    }

    // nothing but the moderation state changes; photos and fields stay as-is
    $places->returnToModeration(Actor::fromRequest($request), $place);

    $result = ['id' => $place->id, 'status' => 'pending'];

    return Envelope::make($result, legacy: $result);
  }
}
