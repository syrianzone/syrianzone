<?php

namespace App\Services\Account;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * A user's Quran listening totals, kept in their settings and counted from
 * deltas: two devices listening at once must both count, which last-write-wins
 * on a total cannot do.
 */
class RadioUsage
{
    public const BYTES_KEY = 'quranRadioBytes';

    public const SECONDS_KEY = 'quranRadioSeconds';

    /**
     * Adds a delta to the user's totals, under a row lock so two devices
     * reporting at once cannot lose an increment.
     *
     * @return array{bytes: int, seconds: int}
     */
    public function add(User $user, int $deltaSeconds, int $deltaBytes): array
    {
        return DB::transaction(function () use ($user, $deltaSeconds, $deltaBytes) {
            $locked = User::whereKey($user->id)->lockForUpdate()->firstOrFail();
            $settings = $locked->settings ?? [];

            $seconds = max(0, (int) ($settings[self::SECONDS_KEY] ?? 0)) + $deltaSeconds;
            $bytes = max(0, (int) ($settings[self::BYTES_KEY] ?? 0)) + $deltaBytes;

            $settings[self::SECONDS_KEY] = $seconds;
            $settings[self::BYTES_KEY] = $bytes;
            $locked->settings = $settings;
            $locked->save();

            return ['bytes' => $bytes, 'seconds' => $seconds];
        });
    }
}
