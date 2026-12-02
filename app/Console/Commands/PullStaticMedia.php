<?php

namespace App\Console\Commands;

use App\Support\Facts;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;

/**
 * Downloads the static media on R2 (`static/...`, see `media:upload-static`)
 * into the gitignored `public/media-local/`, for work without a network. It
 * reads the public `static/manifest.json` and the public files, so it needs no
 * R2 credentials. When the pages read `static/` (#170, step 3),
 * `VITE_MEDIA_BASE=/media-local` makes them load the local copies.
 */
class PullStaticMedia extends Command
{
    protected $signature = 'media:pull {--module= : Pull one module only, for example ramadan}';

    protected $description = 'Download the static media from R2 into public/media-local for offline work';

    public function handle(): int
    {
        $base = rtrim((string) (config('filesystems.disks.r2.url') ?: Facts::media()['public_base']), '/');
        $manifest = Http::timeout(30)->get($base.'/'.UploadStaticMedia::MANIFEST);
        $files = $manifest->successful() ? $manifest->json() : null;
        if (! is_array($files)) {
            $this->error("Could not read {$base}/".UploadStaticMedia::MANIFEST." ({$manifest->status()}). It exists after the first media:upload-static run.");

            return self::FAILURE;
        }

        $module = $this->option('module');
        if ($module !== null) {
            $files = array_filter($files, fn (string $key): bool => str_starts_with($key, "static/{$module}/"), ARRAY_FILTER_USE_KEY);
        }
        if ($files === []) {
            $this->error($module === null ? 'The manifest lists no files.' : "The manifest lists no files for module {$module}.");

            return self::FAILURE;
        }

        $pulled = 0;
        $failed = 0;
        foreach ($files as $key => $size) {
            // The manifest is remote input: it must not name a path outside media-local/static/.
            if (! is_int($size) || ! UploadStaticMedia::isKey((string) $key)) {
                $this->warn(' Refused the manifest key '.json_encode($key).'.');
                $failed++;

                continue;
            }

            $target = public_path('media-local/'.$key);
            if (is_file($target) && filesize($target) === $size) {
                continue;
            }

            $response = Http::timeout(120)->get($base.'/'.implode('/', array_map('rawurlencode', explode('/', $key))));
            if (! $response->successful() || strlen($response->body()) !== $size) {
                $this->warn(" Could not download {$key} ({$response->status()}, ".strlen($response->body())." of {$size} bytes).");
                $failed++;

                continue;
            }
            File::ensureDirectoryExists(dirname($target));
            File::put($target, $response->body());
            $pulled++;
        }

        $this->info("Pulled {$pulled} files into public/media-local. ".(count($files) - $pulled - $failed).' were already there.');

        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }
}
