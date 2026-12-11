<?php

namespace App\Services\Admin;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\MediaStore;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

/**
 * Writes to the hosted file library (the `r2` disk). Which folders and file
 * types are allowed is the caller's input check (AssetUploadController); this
 * authorizes the actor, writes, and drops the cached first page of the
 * listing so a change shows at once.
 */
class AssetLibrary
{
    /** The cached first page of the file listing. */
    public const FIRST_PAGE_CACHE_KEY = 'r2_files_page_first_v2';

    public function __construct(private readonly AssetPolicy $policy) {}

    /**
     * Stores the file publicly as `$folder/$filename` and returns its URL.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function store(Actor $actor, UploadedFile $file, string $folder, string $filename): string
    {
        $this->policy->authorize($actor);

        $disk = Storage::disk('r2');
        $disk->putFileAs($folder, $file, $filename, 'public');

        // Invalidate the first-page cache so the new file appears immediately.
        Cache::forget(self::FIRST_PAGE_CACHE_KEY);

        return $disk->url($folder.'/'.$filename);
    }

    /**
     * Deletes the file at `$path`; false when there is none.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function delete(Actor $actor, string $path): bool
    {
        $this->policy->authorize($actor);

        $disks = MediaStore::deletionDisks('r2');
        if (! array_any($disks, fn (string $disk) => Storage::disk($disk)->exists($path))) {
            return false;
        }

        Cache::forget(self::FIRST_PAGE_CACHE_KEY);
        if (! MediaStore::delete('r2', $path)) {
            throw new \RuntimeException('Could not delete the file from all public media copies.');
        }
        Log::info('R2 asset deleted', ['path' => $path, 'by' => $actor->id()]);

        return true;
    }
}
