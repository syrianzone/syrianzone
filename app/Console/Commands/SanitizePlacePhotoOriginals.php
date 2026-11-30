<?php

namespace App\Console\Commands;

use App\Models\PlacePhoto;
use App\Services\PlaceImageService;
use Illuminate\Console\Command;

class SanitizePlacePhotoOriginals extends Command
{
    protected $signature = 'places:sanitize-originals
    {--dry-run : list what would change without writing or deleting anything}
    {--place= : only photos of this place id}';

    protected $description = 'Replace raw-upload photo originals (client extension, EXIF intact) with re-encoded masters under new names; safe to re-run';

    public function handle(PlaceImageService $images): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $query = PlacePhoto::query()->orderBy('id');
        if ($this->option('place')) {
            $query->where('place_id', $this->option('place'));
        }

        $done = 0;
        $skipped = 0;
        $failed = 0;
        // lazyById, not cursor: rows are updated while the set is walked
        foreach ($query->lazyById(200) as $photo) {
            if ($images->hasSanitizedOriginal($photo)) {
                $skipped++;

                continue;
            }
            if ($dryRun) {
                $this->line("would sanitize photo {$photo->id} ({$photo->original_path})");
                $done++;

                continue;
            }
            try {
                $images->sanitizeOriginal($photo);
                $done++;
            } catch (\Throwable $e) {
                $failed++;
                $this->warn("photo {$photo->id} ({$photo->original_path}): {$e->getMessage()}");
            }
        }

        $verb = $dryRun ? 'would sanitize' : 'sanitized';
        $this->info("{$verb} {$done}, already done {$skipped}, failed {$failed}");

        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }
}
