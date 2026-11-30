<?php

namespace App\Services\Hotels;

use App\Models\Hotel;
use App\Services\HalaSyriaService;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;

/**
 * The public hotels directory (HalaSyria data synced into the local table):
 * one list shape for the paged search and one detail shape, both typed.
 */
class HotelDirectory
{
    public const PER_PAGE = 20;

    /**
     * Every hotel with a position, as map pins, cached until the next sync.
     *
     * @return array<string, mixed>
     */
    public function mapGeoJson(): array
    {
        return Cache::remember(HalaSyriaService::MAP_CACHE_KEY, 300, function () {
            $hotels = Hotel::select('id', 'lat', 'lng', 'name', 'name_ar', 'city', 'city_ar', 'star_rating', 'now_show_rate', 'images', 'slug')->whereNotNull('lat')->whereNotNull('lng')->get();

            return [
                'type' => 'FeatureCollection',
                'features' => $hotels->map(fn ($h) => [
                    'type' => 'Feature',
                    'geometry' => ['type' => 'Point', 'coordinates' => [$h->lng, $h->lat]],
                    'properties' => [
                        'id' => $h->id,
                        'name' => $h->name,
                        'name_ar' => $h->name_ar,
                        'type' => 'hotel',
                        'star_rating' => $h->star_rating,
                        'now_show_rate' => $h->now_show_rate,
                        'city' => $h->city,
                        'city_ar' => $h->city_ar,
                        'thumb_url' => $h->thumb_url,
                        'slug' => $h->slug,
                    ],
                ])->values()->all(),
            ];
        });
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findOrFail(int $id): Hotel
    {
        return Hotel::findOrFail($id);
    }

    /**
     * One page of hotels by name, filtered by the given criteria; an absent
     * filter is ignored. `q` matches the English or Arabic name as a literal
     * substring (`%` and `_` match themselves).
     *
     * @param  array{city?: string, q?: string, min_stars?: int|string, max_price?: float|int|string}  $filters
     * @return LengthAwarePaginator<int, array{id: int, name: string, name_ar: string|null, city: string, city_ar: string|null, slug: string, lat: float, lng: float, star_rating: int|null, now_show_rate: float|null, currency: string, thumb_url: string|null, source_url: string}>
     */
    public function search(array $filters): LengthAwarePaginator
    {
        $query = Hotel::query();

        if (! empty($filters['city'])) {
            $query->where('city', $filters['city']);
        }
        if (! empty($filters['q'])) {
            // An explicit ESCAPE character: MySQL and SQLite disagree on a default.
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $filters['q']).'%';
            $query->where(fn ($w) => $w->whereRaw("name LIKE ? ESCAPE '!'", [$like])
                ->orWhereRaw("name_ar LIKE ? ESCAPE '!'", [$like]));
        }
        if (! empty($filters['min_stars'])) {
            $query->where('star_rating', '>=', (int) $filters['min_stars']);
        }
        if (! empty($filters['max_price'])) {
            $query->where('now_show_rate', '<=', (float) $filters['max_price']);
        }

        return $query->orderBy('name')->orderBy('id')
            ->paginate(self::PER_PAGE)
            ->through(fn (Hotel $hotel) => $this->listItem($hotel));
    }

    /**
     * @return array{id: int, name: string, name_ar: string|null, city: string, city_ar: string|null, slug: string, lat: float, lng: float, star_rating: int|null, now_show_rate: float|null, currency: string, thumb_url: string|null, source_url: string}
     */
    public function listItem(Hotel $hotel): array
    {
        return [
            'id' => (int) $hotel->id,
            'name' => (string) $hotel->name,
            'name_ar' => $hotel->name_ar,
            'city' => (string) $hotel->city,
            'city_ar' => $hotel->city_ar,
            'slug' => (string) $hotel->slug,
            'lat' => (float) $hotel->lat,
            'lng' => (float) $hotel->lng,
            'star_rating' => $hotel->star_rating === null ? null : (int) $hotel->star_rating,
            'now_show_rate' => $hotel->now_show_rate === null ? null : (float) $hotel->now_show_rate,
            'currency' => (string) $hotel->currency,
            'thumb_url' => $this->images($hotel)[0] ?? null,
            'source_url' => (string) $hotel->source_url,
        ];
    }

    /**
     * @return array{id: int, name: string, name_ar: string|null, city: string, city_ar: string|null, slug: string, lat: float, lng: float, star_rating: int|null, now_show_rate: float|null, currency: string, thumb_url: string|null, source_url: string, city_slug: string, rating: float|null, review_count: int, address: string|null, address_ar: string|null, phone: string|null, email: string|null, description: string|null, description_ar: string|null, images: list<string>, has_restaurant: bool, has_swimming_pool: bool, has_spa: bool, has_fitness_center: bool, has_parking: bool, has_airport_shuttle: bool, has_bar: bool, has_room_service: bool}
     */
    public function detail(Hotel $hotel): array
    {
        return [
            ...$this->listItem($hotel),
            'city_slug' => (string) $hotel->city_slug,
            'rating' => $hotel->rating === null ? null : (float) $hotel->rating,
            'review_count' => (int) $hotel->review_count,
            'address' => $hotel->address,
            'address_ar' => $hotel->address_ar,
            'phone' => $hotel->phone,
            'email' => $hotel->email,
            'description' => $hotel->description,
            'description_ar' => $hotel->description_ar,
            'images' => $this->images($hotel),
            'has_restaurant' => (bool) $hotel->has_restaurant,
            'has_swimming_pool' => (bool) $hotel->has_swimming_pool,
            'has_spa' => (bool) $hotel->has_spa,
            'has_fitness_center' => (bool) $hotel->has_fitness_center,
            'has_parking' => (bool) $hotel->has_parking,
            'has_airport_shuttle' => (bool) $hotel->has_airport_shuttle,
            'has_bar' => (bool) $hotel->has_bar,
            'has_room_service' => (bool) $hotel->has_room_service,
        ];
    }

    /**
     * The non-blank image URLs, in their stored order.
     *
     * @return list<string>
     */
    private function images(Hotel $hotel): array
    {
        $out = [];
        foreach (is_array($hotel->images) ? $hotel->images : [] as $url) {
            if (is_string($url) && trim($url) !== '') {
                $out[] = $url;
            }
        }

        return $out;
    }
}
