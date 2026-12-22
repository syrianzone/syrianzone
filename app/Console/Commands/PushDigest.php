<?php

namespace App\Console\Commands;

use App\Jobs\SendPush;
use App\Services\Push\DailyDigest;
use Illuminate\Console\Command;

class PushDigest extends Command
{
    protected $signature = 'push:digest {--dry-run : Print the messages and send nothing}';

    protected $description = 'Notify followers of what was added to jobs, promises and appointments in the last day';

    public function handle(DailyDigest $digest): int
    {
        foreach ($digest->since(now()->subDay()) as $topic => $message) {
            $this->line("{$topic}: {$message->title}\n{$message->body}\n{$message->url}");
            if (! $this->option('dry-run')) {
                SendPush::dispatch($topic, $message);
            }
        }

        return self::SUCCESS;
    }
}
