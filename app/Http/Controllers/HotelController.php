<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\Hotel;
use App\Services\Hotels\HotelDirectory;
use App\Services\HalaSyriaService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class HotelController extends Controller
{
  public function mapData()
  {
    $geojson = Cache::remember(HalaSyriaService::MAP_CACHE_KEY, 300, function () {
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

    return response()->json($geojson)->header('Cache-Control', 'public, max-age=60');
  }

  public function index(Request $request, HotelDirectory $directory)
  {
    $validated = $request->validate([
      'city' => 'sometimes|string|max:100',
      'q' => 'sometimes|string|max:100',
      'min_stars' => 'sometimes|integer|min:1|max:5',
      'max_price' => 'sometimes|numeric|min:0',
      'page' => 'sometimes|integer|min:1',
    ]);

    return Envelope::paginated($directory->search($validated));
  }

  public function show(int $id, HotelDirectory $directory)
  {
    return Envelope::make($directory->detail(Hotel::findOrFail($id)));
  }
}
