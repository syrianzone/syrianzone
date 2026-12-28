<?php

namespace App\Console\Commands;

use App\Models\NewsChannel;
use App\Services\NewsMap\JardSync;
use App\Services\NewsMap\NewsSync;
use Illuminate\Console\Command;

/**
 * Reads the new posts of the official channels into the news map. Scheduled
 * every five minutes (routes/console.php). One channel failing never stops the
 * others.
 */
class SyncNewsMap extends Command
{
    protected $signature = 'news-map:sync {--channel=* : Read only these channels}';

    protected $description = 'Read the new posts of the official channels into the news map';

    public function handle(NewsSync $sync, JardSync $jard): int
    {
        // the reader goes on from the bundled stories: without them it would start an empty map
        if (! NewsChannel::query()->exists()) {
            $this->error('The bundled stories are not loaded: php artisan datasets:seed-once news');

            return self::FAILURE;
        }

        $wanted = (array) $this->option('channel');
        $channels = array_values(array_filter(NewsSync::channels(), fn (string $channel): bool => $wanted === [] || in_array($channel, $wanted, true)));
        if ($channels === []) {
            $this->error('No such channel.');

            return self::FAILURE;
        }

        $result = $sync->run($channels);
        foreach ($result['failed'] as $channel => $error) {
            $this->warn("{$channel}: not read, it is tried again next time ({$error})");
        }
        $this->info("{$result['posts']} new posts, {$result['stories']} stories new or changed.");

        // the second opinion comes after: what the reader found by itself is told by then
        $second = $wanted === [] ? $jard->run() : null;
        if ($second !== null) {
            $second['error'] === null
                ? $this->info("Jard: {$second['posts']} posts, {$second['stories']} stories new or changed.")
                : $this->warn("Jard: not read, it is tried again next time ({$second['error']})");
        }

        // Any channel can be away for a while; only a run that read nothing failed.
        return count($result['failed']) === count($channels) ? self::FAILURE : self::SUCCESS;
    }
}
