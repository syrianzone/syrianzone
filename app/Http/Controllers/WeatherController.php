<?php

namespace App\Http\Controllers;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Responses\Envelope;
use App\Services\Weather\WeatherService;
use App\Support\Facts;
use Illuminate\Http\Request;

class WeatherController extends Controller
{
  // Server-side proxy for the weather worker. The worker answers with a fixed
  // `access-control-allow-origin: https://syrian.zone`, so a browser call fails
  // everywhere except production: staging, local dev, and any preview URL all
  // get a CORS error. Fetching server-side has no CORS at all, and gives us the
  // caching the direct browser call never had.
  //
  // Coordinates are accepted worldwide (diaspora users resolve GPS/IP far
  // outside Syria) but rounded to 1 decimal (about 11 km) before keying and
  // before the upstream call, which collapses nearby points onto one cache
  // entry; entries expire after a short TTL and the route is throttled, so the
  // key space and upstream spend stay bounded without a geographic allowlist.
  // A `governorate` that is not in the shared table never reaches a cache key.

  public function show(Request $request, WeatherService $weather)
  {
    $governorate = $request->query('governorate');
    $lat = $request->query('lat');
    $lon = $request->query('lon');

    $governorateRow = is_string($governorate) ? Facts::governorate($governorate) : null;

    if ($governorateRow !== null) {
      [$lat, $lon] = [(float) $governorateRow['lat'], (float) $governorateRow['lng']];
      $cacheKey = "weather:v2:{$governorate}";
    } elseif ($lat !== null && $lon !== null && is_numeric($lat) && is_numeric($lon)) {
      $lat = (float) $lat;
      $lon = (float) $lon;

      // Round before keying so nearby points collapse onto one cache entry
      // (+ 0.0 folds -0.0 into 0.0, which would otherwise be a second key).
      $lat = round($lat, 1) + 0.0;
      $lon = round($lon, 1) + 0.0;

      if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
        return response()->json(['message' => 'إحداثيات غير صالحة'], 422);
      }

      $governorate = 'custom';
      $cacheKey = "weather:v2:custom:{$lat}:{$lon}";
    } else {
      return response()->json(['message' => 'المحافظة مطلوبة أو إحداثيات صالحة'], 422);
    }

    try {
      $payload = $weather->current($governorate, (float) $lat, (float) $lon, $cacheKey);
    } catch (UpstreamUnavailable) {
      return response()->json(['message' => 'تعذر تحميل الطقس'], 502);
    }

    return Envelope::make($payload)->header('Cache-Control', 'public, max-age=300');
  }
}
