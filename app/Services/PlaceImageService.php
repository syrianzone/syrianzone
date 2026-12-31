<?php

namespace App\Services;

use App\Models\PlacePhoto;
use App\Support\Images\ImageSanitizer;
use App\Support\Images\UnprocessableImage;
use App\Support\MediaStore;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\ImageManager;
use Intervention\Image\Interfaces\ImageInterface;

class PlaceImageService
{
    /** Longest edge of the kept master: twice the display size, enough to re-derive it. */
    public const MASTER_EDGE = 3200;

    public const DISPLAY_EDGE = 1600;

    private const MASTER_SUFFIX = '_master.webp';

    // Stores original + display webp + thumb webp on the media disk and creates the PlacePhoto row.
    public function store(UploadedFile $file, int $placeId, int $sort): PlacePhoto
    {
        return PlacePhoto::create(['place_id' => $placeId, 'sort' => $sort] + $this->writeSet($file, $placeId));
    }

    // Replaces a photo's files with a fresh upload. New filenames on purpose: stale
    // CDN copies of the old paths keep serving regardless of cache-control, so the
    // only reliable bust is a url whose path never existed before.
    public function replace(PlacePhoto $photo, UploadedFile $file): void
    {
        $old = [$photo->original_path, $photo->display_path, $photo->thumb_path];
        $photo->update($this->writeSet($file, $photo->place_id));
        MediaStore::delete(config('filesystems.media_disk'), $old);
    }

    // Regenerates display + thumb from the stored original (e.g. after a pipeline fix).
    public function reprocess(PlacePhoto $photo): void
    {
        $disk = $this->disk();
        if (! $disk->exists($photo->original_path)) {
            throw new \RuntimeException("original missing: {$photo->original_path}");
        }
        [$display, $thumb] = $this->variants(ImageSanitizer::load($disk->get($photo->original_path), self::DISPLAY_EDGE));
        $disk->put($photo->display_path, $display);
        $disk->put($photo->thumb_path, $thumb);
        // bump updated_at so the versioned urls bypass the immutable browser cache
        $photo->touch();
    }

    /** Whether the stored original is one this app encoded (see writeSet), not a raw upload. */
    public function hasSanitizedOriginal(PlacePhoto $photo): bool
    {
        return str_ends_with($photo->original_path, self::MASTER_SUFFIX);
    }

    /**
     * Replaces a raw-upload original (stored before uploads were re-encoded) with
     * a sanitized master under a fresh name, and deletes the raw file. The public
     * display and thumb files are untouched, and so is updated_at, which versions
     * their urls.
     *
     * @throws \RuntimeException when the original is missing or cannot be decoded
     */
    public function sanitizeOriginal(PlacePhoto $photo): void
    {
        $disk = $this->disk();
        $old = $photo->original_path;
        if (! $disk->exists($old)) {
            throw new \RuntimeException("original missing: {$old}");
        }

        $master = $this->encodeMaster(ImageSanitizer::load($disk->get($old), self::MASTER_EDGE));
        $new = dirname($old).'/'.Str::uuid().self::MASTER_SUFFIX;
        if ($disk->put($new, $master) !== true) {
            throw new \RuntimeException("failed writing {$new}");
        }

        // only if the row still names the file we read: a concurrent replace or
        // delete of this photo wins, and the master we just wrote is then the orphan
        $moved = PlacePhoto::query()->toBase()
            ->where('id', $photo->id)->where('original_path', $old)
            ->update(['original_path' => $new]);
        if ($moved !== 1) {
            $disk->delete($new);

            return;
        }

        $photo->original_path = $new;
        $photo->syncOriginalAttribute('original_path');
        MediaStore::delete(config('filesystems.media_disk'), $old);
    }

    // Rotates 90 degrees clockwise using the display as source: the escape hatch for
    // photos whose original is gone (thumb is re-derived so its crop follows the rotation).
    public function rotateClockwise(PlacePhoto $photo): void
    {
        $disk = $this->disk();
        if (! $disk->exists($photo->display_path)) {
            throw new \RuntimeException("display missing: {$photo->display_path}");
        }
        $manager = ImageManager::usingDriver(Driver::class);
        $rotated = (string) $manager->decodeBinary($disk->get($photo->display_path))->rotate(-90)->encode(new WebpEncoder(quality: 80));
        $disk->put($photo->display_path, $rotated);
        $disk->put($photo->thumb_path, (string) $manager->decodeBinary($rotated)->cover(400, 400)->encode(new WebpEncoder(quality: 75)));
        $photo->touch();
    }

    // Deletes the three files for a photo from the media disk (row deletion is the caller's job).
    public function deleteFiles(PlacePhoto $photo): void
    {
        MediaStore::delete(config('filesystems.media_disk'), [$photo->original_path, $photo->display_path, $photo->thumb_path]);
    }

    /**
     * Writes master + variants, verified; returns the path columns.
     *
     * The upload itself is never stored. The kept "original" is a master this app
     * encoded: no EXIF (position, device, time), no trailing bytes, always WebP
     * whatever the client named the file. Its name shares nothing with the public
     * display/thumb names, so it cannot be found from them.
     */
    private function writeSet(UploadedFile $file, int $placeId): array
    {
        $dir = "places/{$placeId}";
        $uuid = (string) Str::uuid();
        $originalPath = "{$dir}/".Str::uuid().self::MASTER_SUFFIX;
        $displayPath = "{$dir}/{$uuid}_display.webp";
        $thumbPath = "{$dir}/{$uuid}_thumb.webp";
        $disk = $this->disk();
        $written = [];

        // encode everything before the first write: a photo that cannot be processed
        // is refused as a validation error and leaves nothing on the disk
        try {
            $image = ImageSanitizer::load((string) file_get_contents($file->getRealPath()), self::MASTER_EDGE);
        } catch (UnprocessableImage $e) {
            throw ValidationException::withMessages(['photo' => ['تعذرت معالجة الصورة، جرّب صورة بأبعاد أصغر أو بصيغة JPG']]);
        }
        $master = $this->encodeMaster($image);
        [$display, $thumb] = $this->variants($image);
        unset($image);

        try {
            // the disk is configured with throw=false, so writes fail by returning false;
            // a silently missing original is unrecoverable data loss, fail the upload instead
            if ($disk->put($originalPath, $master) !== true) {
                throw new \RuntimeException("failed writing {$originalPath}");
            }
            $written[] = $originalPath;

            if ($disk->put($displayPath, $display) !== true) {
                throw new \RuntimeException("failed writing {$displayPath}");
            }
            $written[] = $displayPath;
            if ($disk->put($thumbPath, $thumb) !== true) {
                throw new \RuntimeException("failed writing {$thumbPath}");
            }
            $written[] = $thumbPath;
        } catch (\Throwable $e) {
            // Clean up partial writes so the caller's transaction rollback leaves no orphan files.
            $disk->delete($written);
            throw $e;
        }

        return ['original_path' => $originalPath, 'display_path' => $displayPath, 'thumb_path' => $thumbPath];
    }

    private function disk(): Filesystem
    {
        return Storage::disk(config('filesystems.media_disk'));
    }

    private function encodeMaster(ImageInterface $image): string
    {
        return (string) $image->encode(new WebpEncoder(quality: 90));
    }

    /**
     * Scales the given bitmap down in place.
     *
     * @return array{string, string} display webp, thumb webp
     */
    private function variants(ImageInterface $image): array
    {
        $manager = ImageManager::usingDriver(Driver::class);
        // the thumb crops the 1600px display copy (~20MB decode), never a second
        // full-size decode: that blew the 256M limit in production
        $display = (string) $image->scaleDown(width: self::DISPLAY_EDGE, height: self::DISPLAY_EDGE)->encode(new WebpEncoder(quality: 80));
        $thumb = (string) $manager->decodeBinary($display)->cover(400, 400)->encode(new WebpEncoder(quality: 75));

        return [$display, $thumb];
    }
}
