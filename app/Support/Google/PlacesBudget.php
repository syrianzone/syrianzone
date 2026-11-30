<?php

namespace App\Support\Google;

use Illuminate\Support\Facades\Cache;

/**
 * The site-wide ceiling on paid Google Places calls.
 *
 * The endpoints that reach Google are open to guests and throttled per IP
 * only, so without a shared ceiling a handful of addresses could spend the
 * whole quota. Every caller asks `allow()` right before its request and skips
 * the request when the answer is no.
 */
final class PlacesBudget
{
    /**
     * Counts one call against this minute and today, and says whether it may
     * go out. A refused call is not counted against the day.
     */
    public function allow(): bool
    {
        $now = now();

        return $this->take('minute:'.$now->format('YmdHi'), 120, (int) config('services.google_places.budget_per_minute', 20))
            && $this->take('day:'.$now->format('Ymd'), 2 * 86400, (int) config('services.google_places.budget_per_day', 1000));
    }

    private function take(string $window, int $ttl, int $limit): bool
    {
        if ($limit <= 0) {
            return false;
        }

        $key = 'google-places:budget:'.$window;

        // add() then increment() is atomic on every cache store: two requests
        // can never both read the same count.
        Cache::add($key, 0, $ttl);
        $used = Cache::increment($key);

        // A store that cannot count fails closed: the quota is paid.
        return is_int($used) && $used <= $limit;
    }
}
