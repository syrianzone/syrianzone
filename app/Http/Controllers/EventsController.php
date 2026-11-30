<?php

namespace App\Http\Controllers;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Responses\Envelope;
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
  // that table too (rural Damascus folds into Damascus upstream).

  // the all-syria option: no province filter upstream
  private const ALL = 'all';

  // `today` is the "happening now" list the widgets show; `upcoming` is the next
  // event the homepage spotlight shows. Both are answered from the same query.
  private const SCOPES = ['today', 'upcoming'];

  /**
   * Governorate id => the F3alia province enum upstream uses.
   *
   * @return array<string, string>
   */
  private static function provinces(): array
  {
    $out = [];
    foreach (Facts::governorates() as $row) {
      $out[$row['id']] = $row['f3alia_province'];
    }

    return $out;
  }

  public function today(Request $request, EventsService $events)
  {
    $provinces = self::provinces();
    $keys = array_merge(array_keys($provinces), [self::ALL]);

    $validated = $request->validate([
      'governorate' => 'required|string|in:'.implode(',', $keys),
      'scope' => 'sometimes|in:'.implode(',', self::SCOPES),
    ], [
      'governorate.required' => 'المحافظة مطلوبة',
      'governorate.in' => 'محافظة غير معروفة',
      'scope.in' => 'نطاق غير معروف',
    ]);

    $governorate = $validated['governorate'];
    $scope = $validated['scope'] ?? 'today';
    $today = now()->toDateString();

    try {
      $payload = $events->forDay($governorate, $provinces[$governorate] ?? null, $scope, $today);
    } catch (UpstreamUnavailable) {
      return response()->json(['message' => 'تعذر تحميل الفعاليات'], 502);
    }

    return Envelope::make($payload)->header('Cache-Control', 'public, max-age=300');
  }
}
