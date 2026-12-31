<?php

namespace App\Console\Commands;

use App\Services\Push\PrayerAlerts;
use Illuminate\Console\Command;

class PushPrayerAlerts extends Command
{
    protected $signature = 'push:prayer';

    protected $description = 'Notify followers of the prayers whose time has come';

    public function handle(PrayerAlerts $alerts): int
    {
        $this->info("{$alerts->queueDue()} alerts queued.");

        return self::SUCCESS;
    }
}
