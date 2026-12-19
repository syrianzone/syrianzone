<?php

namespace App\Services\Jobs;

use Illuminate\Support\Carbon;

/** Deadlines are Syrian calendar days, so "today" is the date in Damascus. */
final class JobClock
{
    public static function today(): string
    {
        return Carbon::now('Asia/Damascus')->toDateString();
    }
}
