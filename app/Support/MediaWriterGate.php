<?php

namespace App\Support;

final class MediaWriterGate
{
    /**
     * The operator owns the lock file and the closed marker. A caller that
     * sees an open gate already holds a shared lock, so it can finish before
     * the operator acquires the exclusive lock.
     */
    public static function run(?string $directory, callable $work, callable $blocked, int $waitSeconds = 0): mixed
    {
        if ($directory === null || $directory === '') {
            return $work();
        }

        $lock = self::acquire($directory, $waitSeconds);
        if ($lock === false) {
            return $blocked();
        }

        try {
            return $work();
        } finally {
            fclose($lock);
        }
    }

    /** @return resource|false */
    public static function acquire(string $directory, int $waitSeconds)
    {
        $lock = @fopen($directory.'/writers.lock', 'rb');
        if ($lock === false) {
            return false;
        }
        $marker = $directory.'/closed';
        $deadline = hrtime(true) + $waitSeconds * 1_000_000_000;

        do {
            if (flock($lock, LOCK_SH | LOCK_NB)) {
                clearstatcache(true, $marker);
                if (! file_exists($marker)) {
                    return $lock;
                }
                flock($lock, LOCK_UN);
            }
            if (hrtime(true) >= $deadline) {
                fclose($lock);

                return false;
            }
            usleep(100_000);
        } while (true);
    }

    public static function guardsCommand(string $command, array $datasets = [], bool $seeds = false): bool
    {
        if ($command === 'datasets:seed-once') {
            return $datasets === [] || array_diff($datasets, ['crossings', 'abroad', 'sites', 'jobs']) !== [];
        }
        if (in_array($command, ['migrate', 'migrate:fresh', 'migrate:refresh'], true)) {
            return $seeds;
        }

        return in_array($command, [
            'accounts:purge-deleted',
            'db:seed',
            'geojson:upload-to-r2',
            'ghars:mirror-images',
            'media:upload-static',
            'places:reprocess-photos',
            'places:sanitize-originals',
            'recipes:import-wasfatna',
            'tierlist:migrate-to-r2',
            'wildlife:mirror-images',
        ], true);
    }
}
