<?php

namespace App\Console\Commands;

use App\Models\GharsPlant;
use App\Services\Ghars\GharsData;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

/**
 * Copies the Ghars guide's photos from Wikimedia Commons to the R2 media store
 * at the three widths the pages request (`IMAGE_WIDTHS` in `Domain/ghars/ghars.ts`).
 * Author and license stay in the record and continue to be displayed on the page.
 */
class MirrorGharsImages extends Command
{
    protected $signature = 'ghars:mirror-images
        {--write : Record the R2 key of each mirrored photo on its plant}
        {--dry-run : Only list what would be uploaded}';

    protected $description = 'Mirror the Ghars plant guide photos from Wikimedia Commons to R2';

    /** Mirrors IMAGE_WIDTHS in `Domain/ghars/ghars.ts`; the last is the full-size copy. */
    private const WIDTHS = [500, 960, 1280];

    public function handle(GharsData $data): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $full = self::WIDTHS[count(self::WIDTHS) - 1];

        if (! $dryRun && empty(config('filesystems.disks.r2.bucket'))) {
            $this->error('R2 storage (R2_BUCKET and its credentials) is not configured in this environment.');

            return self::FAILURE;
        }

        $disk = $dryRun ? null : Storage::disk('r2');
        $uploaded = 0;
        $toRecord = [];
        $failed = 0;

        foreach (GharsPlant::query()->orderBy('position')->orderBy('id')->get() as $plant) {
            $record = $plant->record ?? $plant->draft;
            if (! is_array($record) || ! isset($record['image']['commonsFile'])) {
                continue;
            }

            $slug = $plant->slug;
            $image = $record['image'];
            $file = (string) $image['commonsFile'];
            $base = 'ghars/'.$slug.'-'.substr(sha1($file), 0, 8);
            $key = $base.'.jpg';
            $variants = [];
            foreach (self::WIDTHS as $width) {
                $variants[$width] = $width === $full ? $key : $base.'-'.$width.'.jpg';
            }

            $mirrored = ($image['r2Key'] ?? null) === $key
                && ($dryRun || collect($variants)->every(fn (string $k): bool => $disk->exists($k)));
            if ($mirrored) {
                $this->line(" Already mirrored: {$key}");
                $toRecord[] = [$plant, $file, $key];

                continue;
            }

            if ($dryRun) {
                $this->line(" [DRY-RUN] {$file} -> R2: ".implode(', ', $variants));

                continue;
            }

            foreach ($variants as $width => $variantKey) {
                $source = 'https://commons.wikimedia.org/wiki/Special:FilePath/'.rawurlencode($file).'?width='.$width;
                $response = Http::withHeaders(['User-Agent' => 'syrianzone-ghars-mirror/1.0 (+https://syrian.zone/ghars)'])
                    ->timeout(60)
                    ->get($source);

                $type = (string) $response->header('Content-Type');
                if (! $response->successful() || ! str_starts_with($type, 'image/jpeg')) {
                    $this->warn(" Could not fetch {$file} at {$width}px ({$response->status()} {$type}); skipped.");
                    $failed++;

                    continue 2;
                }

                if (! $disk->put($variantKey, $response->body(), ['visibility' => 'public', 'ContentType' => 'image/jpeg'])) {
                    $this->warn(" Could not upload {$file} at {$width}px to R2: {$variantKey}; skipped.");
                    $failed++;

                    continue 2;
                }
            }

            $uploaded++;
            $toRecord[] = [$plant, $file, $key];
            $this->info(" Uploaded: {$key}");
        }

        if ($this->option('write') && ! $dryRun && $toRecord !== []) {
            $recorded = 0;
            foreach ($toRecord as [$plant, $file, $key]) {
                $changed = false;
                if (is_array($plant->record) && ($plant->record['image']['commonsFile'] ?? null) === $file && ($plant->record['image']['r2Key'] ?? null) !== $key) {
                    $rec = $plant->record;
                    $rec['image']['r2Key'] = $key;
                    $plant->record = $rec;
                    $changed = true;
                }
                if (is_array($plant->draft) && ($plant->draft['image']['commonsFile'] ?? null) === $file && ($plant->draft['image']['r2Key'] ?? null) !== $key) {
                    $draft = $plant->draft;
                    $draft['image']['r2Key'] = $key;
                    $plant->draft = $draft;
                    $changed = true;
                }
                if ($changed) {
                    $plant->version++;
                    $plant->save();
                    $recorded++;
                }
            }
            // Reconcile the published cache even when all rows already had their
            // keys recorded (e.g. recovering after an interrupted prior run).
            $data->forget();
            $this->info("Recorded {$recorded} mirrored photo(s) in the database. Run `php artisan ghars:export` to refresh the seed file.");
        }

        $this->line("Done: {$uploaded} uploaded, {$failed} failed.");

        return $failed > 0 ? self::FAILURE : self::SUCCESS;
    }
}
