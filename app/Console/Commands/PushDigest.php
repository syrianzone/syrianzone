<?php

namespace App\Console\Commands;

use App\Jobs\SendPush;
use App\Services\Push\DailyDigest;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

class PushDigest extends Command
{
    /** Up to when the last digest looked, so a late or missed run loses no news. */
    private const CUTOFF = 'push:digest:cutoff';

    protected $signature = 'push:digest {--dry-run : Print the messages and send nothing}';

    protected $description = 'Notify followers, once a day, of what is new in jobs, promises and appointments';

    public function handle(DailyDigest $digest): int
    {
        $now = now();
        $since = Carbon::parse(Cache::get(self::CUTOFF) ?? $now->copy()->subDay());
        $send = ! $this->option('dry-run');

        if ($send && $since->isSameDay($now)) {
            $this->info("Today's digest is out.");

            return self::SUCCESS;
        }
        // Read the news before the cutoff moves, so an error here is tried again in
        // five minutes. Move it before sending, so nobody gets a message twice.
        $messages = $digest->since($since);
        if ($send) {
            Cache::forever(self::CUTOFF, $now->toIso8601String());
        }

        foreach ($messages as $topic => $message) {
            $this->line("{$topic}: {$message->title}\n{$message->body}\n{$message->url}");
            if ($send) {
                SendPush::dispatch($topic, $message);
            }
        }

        return self::SUCCESS;
    }
}
