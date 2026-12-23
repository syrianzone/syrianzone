<?php

namespace App\Console\Commands;

use App\Jobs\SendPush;
use App\Services\Push\DailyDigest;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Throwable;

class PushDigest extends Command
{
    /** Then the topic: up to when its last digest looked, so a late or missed run loses no news. */
    private const CUTOFF = 'push:digest:cutoff:';

    protected $signature = 'push:digest {--dry-run : Print the messages and send nothing}';

    protected $description = 'Notify followers, once a day, of what is new in jobs, promises and appointments';

    public function handle(DailyDigest $digest): int
    {
        $now = now();
        $send = ! $this->option('dry-run');
        $exit = self::SUCCESS;

        foreach (DailyDigest::TOPICS as $topic) {
            $since = Carbon::parse(Cache::get(self::CUTOFF.$topic) ?? $now->copy()->subDay());
            if ($send && $since->isSameDay($now)) {
                continue;
            }

            try {
                $message = $digest->about($topic, $since);
                if ($message !== null) {
                    $this->line("{$topic}: {$message->title}\n{$message->body}\n{$message->url}");
                }
                if ($send) {
                    if ($message !== null) {
                        SendPush::dispatch($topic, $message);
                    }
                    // Last: a topic that failed before this is tried again in five minutes.
                    Cache::forever(self::CUTOFF.$topic, $now->toIso8601String());
                }
            } catch (Throwable $e) {
                report($e);
                $exit = self::FAILURE;
            }
        }

        return $exit;
    }
}
