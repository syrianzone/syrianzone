<?php

namespace App\Http\Controllers;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Responses\Envelope;
use App\Services\Events\EventsRules;
use App\Services\Events\EventsService;
use App\Support\Facts;
use Illuminate\Http\Request;

class EventsController extends Controller
{
  // Server-side proxy for the F3alia events GraphQL API, for the same reason
  // WeatherController proxies the weather worker: a third-party host is never
  // called from the browser. Fetching here also gives us caching, a stable
  // normalized shape, and one place to do the "today" filtering.
  //
  // The governorate key is validated against the shared governorate table
  // rather than passed through, so this cannot become an open GraphQL proxy and
  // the cache stays bounded. The F3alia province id per governorate comes from
  // that table too (rural Damascus folds into Damascus upstream). The accepted
  // keys and scopes, and the province table, live in EventsRules.

  public function today(Request $request, EventsService $events)
  {
    $provinces = EventsRules::provinces();

    $validated = $request->validate(EventsRules::today(), EventsRules::todayMessages());

    $governorate = $validated['governorate'];
    $scope = $validated['scope'] ?? 'today';
    // the calendar day in Syria: in UTC it is still yesterday until 03:00
    $today = now(Facts::syria()['timezone'])->toDateString();

    try {
      $payload = $events->forDay($governorate, $provinces[$governorate] ?? null, $scope, $today);
    } catch (UpstreamUnavailable) {
      return response()->json(['message' => 'تعذر تحميل الفعاليات'], 502);
    }

    return Envelope::make($payload)->header('Cache-Control', 'public, max-age=300');
  }
}
