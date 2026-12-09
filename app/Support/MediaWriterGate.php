<?php

namespace App\Support;

final class MediaWriterGate
{
    public const RETRY_EXIT = 75;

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

        $lock = @fopen($directory.'/writers.lock', 'rb');
        if ($lock === false) {
            return $blocked();
        }

        $marker = $directory.'/closed';
        $deadline = hrtime(true) + $waitSeconds * 1_000_000_000;

        try {
            do {
                if (flock($lock, LOCK_SH | LOCK_NB)) {
                    clearstatcache(true, $marker);
                    if (! file_exists($marker)) {
                        return $work();
                    }
                    flock($lock, LOCK_UN);
                }

                if (hrtime(true) >= $deadline) {
                    return $blocked();
                }
                usleep(100_000);
            } while (true);
        } finally {
            fclose($lock);
        }
    }

    public static function guardsCommand(?string $command): bool
    {
        return in_array($command, [
            'accounts:purge-deleted',
            'datasets:seed-once',
            'db:seed',
            'geojson:upload-to-r2',
            'media:upload-static',
            'places:reprocess-photos',
            'places:sanitize-originals',
            'recipes:import-wasfatna',
            'tierlist:migrate-to-r2',
            'wildlife:mirror-images',
        ], true);
    }
}
