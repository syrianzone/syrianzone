<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;

/**
 * The media store (the Cloudflare R2 bucket) as other code needs to know it.
 */
final class MediaStore
{
    /**
     * The hosts that serve the media store: the host of `R2_URL`, the host of
     * `public_base` in `resources/data/media.json`, and the host of each base
     * in `filesystems.media_bases`.
     *
     * The first two can name different hosts while the public base moves: the
     * first is set on the server, the second ships with a release. A stored row
     * keeps the URL it was written with, so the third list keeps a host ours
     * after both have moved away from it.
     *
     * @return list<string> host names in lower case
     */
    public static function hosts(): array
    {
        $bases = [
            config('filesystems.disks.r2.url'),
            Facts::media()['public_base'],
            ...(array) config('filesystems.media_bases', []),
        ];
        $hosts = array_map(fn ($base) => is_string($base) ? parse_url($base, PHP_URL_HOST) : null, $bases);

        return array_values(array_unique(array_map('strtolower', array_filter($hosts, 'is_string'))));
    }

    /** @return list<string> */
    public static function deletionDisks(string $disk): array
    {
        $legacy = config('filesystems.legacy_media_disk');

        return $disk === 'r2' && $legacy === 'r2-legacy' ? [$disk, $legacy] : [$disk];
    }

    /** Delete keys after the caller has checked ownership and references. */
    public static function delete(string $disk, string|array $keys): bool
    {
        $deleted = true;
        foreach (self::deletionDisks($disk) as $copy) {
            try {
                $deleted = Storage::disk($copy)->delete($keys) && $deleted;
            } catch (\Throwable $error) {
                report($error);
                $deleted = false;
            }
        }

        return $deleted;
    }
}
