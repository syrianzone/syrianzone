<?php

namespace App\Services\Push;

use App\Http\Controllers\PrayerController;
use App\Jobs\SendPush;
use App\Models\PushSubscription;
use App\Support\Facts;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Throwable;

/**
 * Announces each prayer in the governorates that have a follower, by the
 * site's default calculation method.
 */
final class PrayerAlerts
{
    private const PRAYERS = [
        'Fajr' => 'الفجر',
        'Dhuhr' => 'الظهر',
        'Asr' => 'العصر',
        'Maghrib' => 'المغرب',
        'Isha' => 'العشاء',
    ];

    /**
     * The production scheduler sleeps 60 seconds after each run, so it drifts
     * and skips a minute now and then. A prayer is due for this long.
     */
    private const WINDOW_MINUTES = 5;

    /** Queues the alerts that are due now and returns how many. */
    public function queueDue(): int
    {
        $now = Carbon::now(Facts::syria()['timezone']);
        $queued = 0;

        $governorates = PushSubscription::query()->following('prayer')->whereNotNull('governorate')->distinct()->pluck('governorate');
        foreach ($governorates as $governorate) {
            $timings = PrayerController::timingsForGovernorate($governorate)['timings'] ?? [];
            foreach (self::PRAYERS as $key => $name) {
                if (! isset($timings[$key])) {
                    continue;
                }
                $at = $now->copy()->setTimeFromTimeString($timings[$key]);
                if ($now->lt($at) || $now->gte($at->copy()->addMinutes(self::WINDOW_MINUTES))) {
                    continue;
                }
                // Two releases overlap during a deploy: the first to add the key sends.
                $claim = "push:prayer:{$governorate}:{$at->toDateString()}:{$key}";
                if (! Cache::add($claim, true, 3600)) {
                    continue;
                }

                try {
                    SendPush::dispatch('prayer', new PushMessage(
                        title: "حان وقت صلاة {$name}",
                        body: Facts::governorate($governorate)['name_ar'].' '.$timings[$key],
                        url: '/muslim/prayer',
                        ttl: 600,
                        urgent: true,
                    ), $governorate);
                } catch (Throwable $e) {
                    // Not queued, so the next minute may try again.
                    Cache::forget($claim);
                    throw $e;
                }
                $queued++;
            }
        }

        return $queued;
    }
}
