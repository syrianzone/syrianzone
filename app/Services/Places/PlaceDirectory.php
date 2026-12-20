<?php

namespace App\Services\Places;

use App\Models\Place;
use App\Models\PlacePhoto;
use App\Support\ArabicSearch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The read side of Mishwar: the queries the pages and the JSON API answer
 * from. Writes go through PlaceModerationService; presentation through
 * PlacePresenter.
 */
class PlaceDirectory
{
    public const PER_PAGE = 20;

    public const PHOTOS_PER_PAGE = 24;

    /**
     * List shapes only read the first thumb, so only the cover photo (lowest
     * sort) of each place is loaded, and only the columns thumb_url needs. A
     * place can carry up to ten photos; the map alone was pulling every one.
     *
     * @return array<string, \Closure>
     */
    public static function thumbPhotos(): array
    {
        // updated_at feeds the cache-busting ?v= in thumb_url
        return ['photos' => fn ($q) => $q
            ->select('id', 'place_id', 'thumb_path', 'sort', 'updated_at')
            ->whereRaw('place_photos.sort = (select min(cover.sort) from place_photos as cover where cover.place_id = place_photos.place_id)')];
    }

    /** Any place by id, whatever its status (a shared map link may name a merged one). */
    public function find(int $id): ?Place
    {
        return Place::find($id);
    }

    /** A published place, or null. */
    public function findApproved(int $id): ?Place
    {
        return Place::where('status', 'approved')->find($id);
    }

    /** A place with its author and photos, whatever its status, or null. */
    public function findForDetail(int $id): ?Place
    {
        return Place::with(['user', 'photos'])->find($id);
    }

    /**
     * A place with its author and photos, whatever its status.
     *
     * @throws ModelNotFoundException
     */
    public function findForDetailOrFail(int $id): Place
    {
        return Place::with(['user', 'photos'])->findOrFail($id);
    }

    /**
     * The newest published places.
     *
     * @return LengthAwarePaginator<int, Place>
     */
    public function latestApproved(): LengthAwarePaginator
    {
        return Place::where('status', 'approved')
            ->with(self::thumbPhotos())
            ->latest()
            ->paginate(self::PER_PAGE);
    }

    /**
     * Published places matching the list filters: one author, a category, a
     * governorate (the one its pin falls in), a folded Arabic search over the
     * name and description, newest or most saved first.
     *
     * @param  array{user_id?: int|string|null, category?: string|null, governorate?: string|null, q?: string|null, sort?: string|null}  $filters
     * @return LengthAwarePaginator<int, Place>
     */
    public function search(array $filters): LengthAwarePaginator
    {
        return $this->searchQuery($filters)->paginate(self::PER_PAGE);
    }

    /**
     * Slice approved places matching the list filters directly on the full query
     * using SQL offset/limit so callers (such as Public MCP) can paginate across
     * all matching rows without double-paginating.
     *
     * @param  array{user_id?: int|string|null, category?: string|null, governorate?: string|null, q?: string|null, sort?: string|null}  $filters
     * @return array{places: list<Place>, total: int}
     */
    public function searchSlice(array $filters, int $limit, int $offset = 0): array
    {
        $query = $this->searchQuery($filters);
        $total = (clone $query)->count();
        $places = $query->skip(max(0, $offset))->take(max(1, $limit))->get()->all();

        return [
            'places' => $places,
            'total' => $total,
        ];
    }

    /**
     * @param  array{user_id?: int|string|null, category?: string|null, governorate?: string|null, q?: string|null, sort?: string|null}  $filters
     * @return Builder<Place>
     */
    private function searchQuery(array $filters): Builder
    {
        $query = Place::where('status', 'approved')->with(self::thumbPhotos());

        if (! empty($filters['user_id'])) {
            $query->where('user_id', $filters['user_id']);
        }
        if (! empty($filters['category'])) {
            $query->where('category', $filters['category']);
        }
        if (! empty($filters['governorate'])) {
            $governorate = $filters['governorate'];
            $map = app(PlaceGovernorates::class)->map();
            $query->whereIn('id', array_keys(array_filter($map, fn (string $gov): bool => $gov === $governorate)));
        }
        if (! empty($filters['q'])) {
            $q = $filters['q'];
            // Places are named and described in Arabic: both sides fold, so «احمد»
            // finds «أحمد» and «صلاه» finds «صلاة».
            $needle = ArabicSearch::fold($q);
            if ($needle === '') {
                $needle = $q;
            }
            // A literal substring: `%` and `_` match themselves. An explicit ESCAPE
            // character, because MySQL and SQLite disagree on a default.
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $needle).'%';
            $query->where(fn ($w) => $w->whereRaw("name_fold LIKE ? ESCAPE '!'", [$like])
                ->orWhereRaw("description_fold LIKE ? ESCAPE '!'", [$like]));
        }
        if (($filters['sort'] ?? 'newest') === 'popular') {
            $query->orderByDesc('saves_count')->latest();
        } else {
            $query->latest();
        }

        return $query;
    }

    /**
     * Places within `$radiusKm` of a point, nearest first, each carrying its
     * `distance_m`. Published places only, plus the pending places of
     * `$pendingOwnerId` (a requester's own submissions, never other users').
     *
     * @return Collection<int, Place>
     */
    public function nearby(float $lat, float $lng, float $radiusKm, int $limit, ?int $excludeId = null, ?int $pendingOwnerId = null): Collection
    {
        $latDelta = $radiusKm / 111.045;
        $lngDelta = $radiusKm / (111.045 * max(cos(deg2rad($lat)), 0.01));
        $radiusM = $radiusKm * 1000;
        // Longitude degrees shrink with latitude; squared, it weights the planar
        // distance the database sorts by.
        $lngWeight = cos(deg2rad($lat)) ** 2;

        return Place::where(function ($q) use ($pendingOwnerId) {
            $q->where('status', 'approved');
            if ($pendingOwnerId !== null) {
                $q->orWhere(fn ($own) => $own->where('status', 'pending')->where('user_id', $pendingOwnerId));
            }
        })
            ->when($excludeId !== null, fn ($q) => $q->where('id', '!=', $excludeId))
            ->whereBetween('lat', [$lat - $latDelta, $lat + $latDelta])
            ->whereBetween('lng', [$lng - $lngDelta, $lng + $lngDelta])
            // A dense box can hold thousands of places for a list of `$limit`: the
            // database keeps the nearest by planar distance (plain arithmetic, so
            // it runs on every driver), and the exact distance below orders them.
            // Twice the limit covers the rows the two measures rank differently.
            ->orderByRaw('(lat - ?) * (lat - ?) + (lng - ?) * (lng - ?) * ?', [$lat, $lat, $lng, $lng, $lngWeight])
            ->orderBy('id')
            ->limit($limit * 2)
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
            ->values();
    }

    /**
     * Every published place as a map pin, cached until a moderation or photo
     * change clears it.
     *
     * @return array{type: 'FeatureCollection', features: list<array{type: 'Feature', geometry: array{type: 'Point', coordinates: array{0: float, 1: float}}, properties: array{id: int, name: string, category: string, user_id: int, thumb_url: string|null}}>}
     */
    public function mapGeoJson(): array
    {
        return Cache::flexible(PlaceModerationService::MAP_CACHE_KEY, [300, 600], function () {
            // Every approved place is a pin, so this is the largest read in the
            // module and it is rebuilt after any moderation or photo change. Plain
            // rows instead of a model per place and per photo, with only the pin's
            // columns (no description, no moderation fields) and only the cover.
            $minSortByPlace = DB::table('place_photos')
                ->selectRaw('place_id, min(sort) as min_sort')
                ->groupBy('place_id');

            $covers = DB::table('place_photos')
                ->join('places', 'places.id', '=', 'place_photos.place_id')
                ->joinSub($minSortByPlace, 'cover', function ($join): void {
                    $join->on('cover.place_id', '=', 'place_photos.place_id')
                        ->on('cover.min_sort', '=', 'place_photos.sort');
                })
                ->where('places.status', 'approved')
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
    }

    /**
     * Photos of published places, newest first, each with its place's name,
     * category and position; optionally one author's only.
     *
     * @return LengthAwarePaginator<int, PlacePhoto>
     */
    public function photoGrid(?int $userId): LengthAwarePaginator
    {
        return PlacePhoto::join('places', 'places.id', '=', 'place_photos.place_id')
            ->where('places.status', 'approved')
            ->when($userId !== null, fn ($q) => $q->where('places.user_id', $userId))
            // place_photos.* keeps updated_at on the model so thumb_url/display_url stay versioned
            ->select(
                'place_photos.*',
                'places.name as place_name',
                'places.category as place_category',
                'places.lat as place_lat',
                'places.lng as place_lng'
            )
            ->orderByDesc('place_photos.id')
            ->paginate(self::PHOTOS_PER_PAGE);
    }

    /**
     * A user's own places, whatever their status, newest first.
     *
     * @return LengthAwarePaginator<int, Place>
     */
    public function ownedBy(int $userId): LengthAwarePaginator
    {
        return Place::where('user_id', $userId)
            ->with(self::thumbPhotos())
            ->latest()
            ->paginate(self::PER_PAGE);
    }

    /**
     * The published places a user saved, most recently saved first.
     *
     * @return LengthAwarePaginator<int, Place>
     */
    public function savedBy(int $userId): LengthAwarePaginator
    {
        // Join instead of whereHas so the list orders by when the user saved, not by place age.
        return Place::query()
            ->join('place_saves', 'place_saves.place_id', '=', 'places.id')
            ->where('place_saves.user_id', $userId)
            ->where('places.status', 'approved')
            ->orderByDesc('place_saves.created_at')
            ->select('places.*')
            ->with(self::thumbPhotos())
            ->paginate(self::PER_PAGE);
    }

    /**
     * One of the user's own places. A stranger's place and an unknown id are
     * the same 404, so ownership never leaks existence.
     *
     * @throws ModelNotFoundException
     */
    public function findOwnedOrFail(int $userId, int $id): Place
    {
        return Place::where('user_id', $userId)->findOrFail($id);
    }

    /**
     * A photo on one of the user's own places (a 404 otherwise, as findOwnedOrFail).
     *
     * @throws ModelNotFoundException
     */
    public function findOwnedPhotoOrFail(int $userId, int $id): PlacePhoto
    {
        return PlacePhoto::whereHas('place', fn ($q) => $q->where('user_id', $userId))->findOrFail($id);
    }
}
