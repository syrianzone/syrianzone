<?php

namespace App\Console\Commands;

use App\Services\Jobs\JobSources;
use App\Services\Jobs\JobSyncService;
use Illuminate\Console\Command;

/**
 * Reads every official job page and updates /jobs: adds new openings, closes
 * the ones that were taken down or whose deadline passed. Scheduled daily
 * (routes/console.php). One source failing never stops the others.
 */
class SyncJobListings extends Command
{
    protected $signature = 'jobs:sync {--source=* : Read only these sources (keys of resources/data/job-sources.json)}';

    protected $description = 'Update the jobs section from the official job pages';

    public function handle(JobSyncService $sync): int
    {
        $wanted = (array) $this->option('source');
        $sources = array_filter(JobSources::all(), fn (array $s): bool => $wanted === [] || in_array($s['key'], $wanted, true));
        if ($sources === []) {
            $this->error('No such source.');

            return self::FAILURE;
        }

        $failed = 0;
        foreach ($sources as $source) {
            $result = $sync->syncSource($source);
            if ($result['ok']) {
                $this->info("{$source['key']}: {$result['open']} open, {$result['added']} new, {$result['closed']} closed");
            } else {
                $failed++;
                $this->warn("{$source['key']}: not read, its jobs are unchanged ({$result['error']})");
            }
        }

        $this->info("{$sync->closeEnded()} closed because they ended.");

        // Some sites are down on any given day; only a run that read nothing failed.
        return $failed === count($sources) ? self::FAILURE : self::SUCCESS;
    }
}
