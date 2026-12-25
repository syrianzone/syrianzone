<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

/**
 * Copies the static editorial media that lives under `public/` to the R2
 * media store, at `static/{module}/{path below the module's folder}`. Pages
 * can then load it from the media host, and the folders can leave Git (#170).
 *
 * An object under `static/` never changes: it is stored with an immutable
 * Cache-Control, so a key that exists is skipped and an edited file needs a
 * new name. The run then writes `static/manifest.json`, which maps every key
 * under `static/` to its size. The list comes from the bucket, not from this
 * checkout, so it stays correct after the folders leave Git. `media:pull`
 * downloads from that list and needs no R2 credentials.
 */
class UploadStaticMedia extends Command
{
    public const MANIFEST = 'static/manifest.json';

    /** Module => its folder under `public/`. */
    public const MODULES = [
        'syid' => 'syid-assets',
        'justice' => 'assets/justice',
        'ramadan' => 'images/ramadan',
        'compass' => 'images/compass',
        'currency' => 'images/currency',
        'govtcvs' => 'images/govtcvs',
        'shawarma' => 'assets/shawarma',
        'fakenews' => 'assets/fakenews',
        'house' => 'images/house',
    ];

    /** Code and data stay in Git: they change in place, and an R2 object must not. */
    private const NOT_MEDIA = ['js', 'json'];

    protected $signature = 'media:upload-static
        {--module= : Upload one module only, for example ramadan}
        {--dry-run : Only list what would be uploaded}';

    protected $description = 'Upload the static media under public/ to R2 (static/...) and refresh its manifest';

    /**
     * Whether both commands accept a key: a file path below `static/`, with no
     * dot name, no control character and no `.php`. `media:pull` writes the key
     * as a path below `public/` on a developer machine, where `php artisan serve`
     * runs a `.php` file.
     */
    public static function isKey(string $key): bool
    {
        return preg_match('#^static(/(?!\.)[^/\\\\\x00-\x1f]+)+\z#', $key) === 1
            && ! str_contains(strtolower($key), '.php');
    }

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $modules = self::MODULES;
        $only = $this->option('module');
        if ($only !== null) {
            if (! isset($modules[$only])) {
                $this->error("Unknown module {$only}. Known modules: ".implode(', ', array_keys($modules)).'.');

                return self::FAILURE;
            }
            $modules = [$only => $modules[$only]];
        }

        // .env.example names the bucket and leaves the key blank, so the bucket alone proves nothing.
        $configured = ! empty(config('filesystems.disks.r2.bucket')) && ! empty(config('filesystems.disks.r2.key'));
        if (! $configured && ! $dryRun) {
            $this->error('R2 storage (R2_BUCKET and its credentials) is not configured in this environment.');

            return self::FAILURE;
        }
        $disk = $configured ? Storage::disk('r2') : null;
        if ($dryRun) {
            return $this->upload($modules, $disk, true);
        }

        // One real run at a time: two runs that both list the bucket before either
        // writes the manifest would each leave the uploads of the other out of it.
        // A run that dies keeps the lock until it expires.
        $result = Cache::lock('media:upload-static', 600)->get(fn (): int => $this->upload($modules, $disk, false));
        if ($result === false) {
            $this->error('Another media:upload-static run is in progress. Run it again when that one ends.');

            return self::FAILURE;
        }

        return $result;
    }

    /**
     * @param  array<string, string>  $modules  module => its folder under `public/`
     */
    private function upload(array $modules, ?FilesystemAdapter $disk, bool $dryRun): int
    {
        [$sizes, $hashes] = $disk ? $this->remoteFiles($disk) : [[], []];

        $uploaded = 0;
        $failed = 0;
        foreach ($modules as $module => $folder) {
            if (! File::isDirectory(public_path($folder))) {
                $this->line(" public/{$folder} is not in this checkout; skipped.");

                continue;
            }

            foreach (File::allFiles(public_path($folder)) as $file) {
                if (in_array(strtolower($file->getExtension()), self::NOT_MEDIA, true)) {
                    continue;
                }
                $key = 'static/'.$module.'/'.str_replace(DIRECTORY_SEPARATOR, '/', $file->getRelativePathname());
                if (! self::isKey($key)) {
                    $this->warn(" public/{$folder}/{$file->getRelativePathname()} has a name that media:pull refuses; not uploaded.");
                    $failed++;

                    continue;
                }

                if (isset($sizes[$key])) {
                    $same = isset($hashes[$key])
                        ? $hashes[$key] === md5_file($file->getRealPath())
                        : $sizes[$key] === $file->getSize();
                    if (! $same) {
                        $this->warn(" {$key} differs from the copy on R2. R2 objects do not change: give the file a new name.");
                        $failed++;
                    }

                    continue;
                }

                if ($dryRun) {
                    $this->line(" [DRY-RUN] public/{$folder}/{$file->getRelativePathname()} -> R2: {$key}");
                    $uploaded++;

                    continue;
                }

                // The r2 disk does not throw, so a rejected write only shows as `false`.
                $stream = fopen($file->getRealPath(), 'r');
                $stored = $stream !== false
                    && $disk->put($key, $stream, ['visibility' => 'public', 'CacheControl' => 'public, max-age=31536000, immutable']);
                if (is_resource($stream)) {
                    fclose($stream);
                }
                if (! $stored) {
                    $this->warn(" Could not upload {$key} to R2.");
                    $failed++;

                    continue;
                }
                $sizes[$key] = $file->getSize();
                $uploaded++;
            }
        }

        if ($dryRun) {
            $this->info("Dry run: {$uploaded} files to upload.");

            return $failed === 0 ? self::SUCCESS : self::FAILURE;
        }

        ksort($sizes);
        $manifest = json_encode((object) $sizes, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)."\n";
        if (! $disk->put(self::MANIFEST, $manifest, ['visibility' => 'public', 'CacheControl' => 'no-cache', 'ContentType' => 'application/json'])) {
            $this->error(' Could not write '.self::MANIFEST.' to R2.');

            return self::FAILURE;
        }

        $this->info("Uploaded {$uploaded} files. static/ now holds ".count($sizes).' files.');

        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }

    /**
     * Every file under `static/` in the bucket, from one listing: its size, and
     * its MD5 where the store gives one. R2 gives it as the ETag of an object
     * that was uploaded in one part, which holds for a file below 16 MB. Where
     * there is none, only the size can show that a file was edited.
     *
     * @return array{array<string, int>, array<string, string>} key => size in bytes, key => MD5
     */
    private function remoteFiles(FilesystemAdapter $disk): array
    {
        $sizes = [];
        $hashes = [];
        foreach ($disk->listContents('static', true) as $item) {
            if (! $item->isFile() || $item->path() === self::MANIFEST) {
                continue;
            }
            $sizes[$item->path()] = (int) $item->fileSize();
            $etag = trim((string) ($item->extraMetadata()['ETag'] ?? ''), '"');
            if (preg_match('/^[0-9a-f]{32}$/', $etag) === 1) {
                $hashes[$item->path()] = $etag;
            }
        }

        return [$sizes, $hashes];
    }
}
