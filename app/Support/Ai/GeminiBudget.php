<?php

namespace App\Support\Ai;

use Illuminate\Support\Facades\Cache;

/**
 * Site-wide ceiling on paid Gemini API calls.
 *
 * Every caller invokes `allow()` right before sending a request to Google's
 * Generative Language API, failing closed if the limit is <= 0 or the cache
 * store cannot atomically increment the counter.
 */
final class GeminiBudget
{
    /**
     * Counts one call against the current minute and day windows and reports
     * whether the request may proceed. A call refused at the minute window
     * does not consume the daily budget.
     */
    public function allow(): bool
    {
        $now = now();

        return $this->take('minute:'.$now->format('YmdHi'), 120, (int) config('services.gemini.budget_per_minute', 15))
            && $this->take('day:'.$now->format('Ymd'), 172800, (int) config('services.gemini.budget_per_day', 300));
    }

    /**
     * @return array{minute_used: int, minute_limit: int, day_used: int, day_limit: int}
     */
    public function usage(): array
    {
        $now = now();

        return [
            'minute_used' => (int) Cache::get('gemini:budget:minute:'.$now->format('YmdHi'), 0),
            'minute_limit' => (int) config('services.gemini.budget_per_minute', 15),
            'day_used' => (int) Cache::get('gemini:budget:day:'.$now->format('Ymd'), 0),
            'day_limit' => (int) config('services.gemini.budget_per_day', 300),
        ];
    }

    private function take(string $window, int $ttl, int $limit): bool
    {
        if ($limit <= 0) {
            return false;
        }

        $key = 'gemini:budget:'.$window;

        Cache::add($key, 0, $ttl);
        $used = Cache::increment($key);

        return is_int($used) && $used <= $limit;
    }
}
