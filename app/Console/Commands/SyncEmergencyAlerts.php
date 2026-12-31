<?php

namespace App\Console\Commands;

use App\Services\Alerts\EmergencyAlertSyncService;
use Illuminate\Console\Command;

/**
 * Synchronizes official CAP 1.2 alerts from Syria's ClimWeb RSS feed.
 * Scheduled every fifteen minutes in production (`routes/console.php`).
 */
class SyncEmergencyAlerts extends Command
{
    protected $signature = 'alerts:sync
        {--force : Bypass ETag / Last-Modified and re-check all feed items}
        {--url= : Optional CAP RSS feed URL override}';

    protected $description = 'Sync official national early warning CAP 1.2 alerts from ClimWeb';

    public function handle(EmergencyAlertSyncService $sync): int
    {
        $url = $this->option('url');
        $result = $sync->sync(
            feedUrl: is_string($url) && trim($url) !== '' ? trim($url) : null,
            force: (bool) $this->option('force'),
        );

        if (($result['truncated'] ?? 0) > 0) {
            $this->warn(sprintf(
                'Feed contained %d items; processed newest %d and skipped %d older item(s).',
                $result['seen'],
                $result['seen'] - $result['truncated'],
                $result['truncated'],
            ));
        }

        foreach ($result['errors'] as $error) {
            $this->warn($error);
        }

        if (! $result['ok']) {
            $this->error("Alerts sync failed (source status: {$result['source_status']}).");

            return self::FAILURE;
        }

        if ($result['not_modified']) {
            $this->info('Alerts feed not modified (HTTP 304).');

            return self::SUCCESS;
        }

        $this->info(sprintf(
            'Alerts synced: %d seen, %d new, %d updated, %d skipped (status: %s).',
            $result['seen'],
            $result['ingested'],
            $result['updated'],
            $result['skipped'],
            $result['source_status'],
        ));

        return self::SUCCESS;
    }
}
