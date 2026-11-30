<?php

namespace App\Support\Images;

use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\ImageManager;
use Intervention\Image\Interfaces\ImageInterface;

/**
 * Turns uploaded bytes into a bitmap that is safe to re-encode and store.
 *
 * An upload is never stored as sent: the file a visitor can fetch is always
 * one this app encoded, so it carries no metadata (EXIF position, device,
 * time) and no trailing payload, and its type is the one we chose.
 */
final class ImageSanitizer
{
    /** @var list<int> */
    private const TYPES = [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP];

    /** Headroom kept free for the request itself and for the encoders. */
    private const RESERVE_BYTES = 24 * 1024 * 1024;

    /**
     * Decode a JPEG, PNG or WebP, scale it down to fit `$maxEdge` and apply
     * its EXIF orientation. Encoding the result drops every metadata block.
     *
     * The full-size bitmap is decoded once and rotated only after scaling: a
     * rotation at full size doubles the peak memory, which is what took a
     * large upload over the limit. A bitmap that cannot fit is refused before
     * GD allocates it, because running out of memory cannot be caught.
     *
     * @throws UnprocessableImage
     */
    public static function load(string $binary, int $maxEdge): ImageInterface
    {
        $info = @getimagesizefromstring($binary);
        if ($info === false || ! in_array($info[2] ?? null, self::TYPES, true) || $info[0] < 1 || $info[1] < 1) {
            throw new UnprocessableImage('not a JPEG, PNG or WebP image');
        }

        if (! self::fitsInMemory((int) $info[0], (int) $info[1], $maxEdge)) {
            throw new UnprocessableImage("{$info[0]}x{$info[1]} does not fit in memory");
        }

        try {
            return ImageManager::usingDriver(Driver::class, autoOrientation: false)
                ->decodeBinary($binary)
                ->scaleDown(width: $maxEdge, height: $maxEdge)
                ->orient();
        } catch (\Throwable $e) {
            throw new UnprocessableImage('cannot be decoded: '.$e->getMessage(), previous: $e);
        }
    }

    /**
     * GD holds a truecolor bitmap at 4 bytes per pixel; the scaled copy exists
     * alongside the full one for a moment.
     */
    private static function fitsInMemory(int $width, int $height, int $maxEdge): bool
    {
        $limit = self::memoryLimit();
        if ($limit === null) {
            return true;
        }

        $scaledEdge = min($maxEdge, max($width, $height));
        $needed = (int) ($width * $height * 4 * 1.1) + $scaledEdge * $scaledEdge * 4 + self::RESERVE_BYTES;

        return memory_get_usage(true) + $needed <= $limit;
    }

    private static function memoryLimit(): ?int
    {
        $raw = trim((string) ini_get('memory_limit'));
        if ($raw === '' || $raw === '-1') {
            return null;
        }

        $value = (int) $raw;

        return match (strtolower(substr($raw, -1))) {
            'g' => $value * 1024 ** 3,
            'm' => $value * 1024 ** 2,
            'k' => $value * 1024,
            default => $value,
        };
    }
}
