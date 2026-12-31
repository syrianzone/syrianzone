<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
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

/**
 * Sanitizes and stores recipe images as WebP display + square thumbnail copies
 * on the configured media disk (`r2` in production, `public` locally).
 */
final class RecipeImageService
{
    public const DISPLAY_EDGE = 1600;

    public const THUMB_EDGE = 400;

    /**
     * @return array{image_path: string, image_thumb_path: string}
     */
    public function storeUpload(UploadedFile $file): array
    {
        $bytes = @file_get_contents($file->getRealPath());
        if (! is_string($bytes) || $bytes === '') {
            throw ValidationException::withMessages(['image' => ['تعذرت قراءة ملف الصورة المرفوع.']]);
        }

        return $this->storeBytes($bytes);
    }

    /**
     * @return array{image_path: string, image_thumb_path: string}
     */
    public function storeBytes(string $bytes): array
    {
        try {
            $image = ImageSanitizer::load($bytes, self::DISPLAY_EDGE);
        } catch (UnprocessableImage) {
            throw ValidationException::withMessages(['image' => ['تعذرت معالجة الصورة، جرّب صورة بأبعاد أصغر أو بصيغة JPG أو WebP.']]);
        }

        $display = (string) $image->scaleDown(width: self::DISPLAY_EDGE, height: self::DISPLAY_EDGE)
            ->encode(new WebpEncoder(quality: 82));
        unset($image);

        $manager = ImageManager::usingDriver(Driver::class);
        $thumb = (string) $manager->decodeBinary($display)
            ->cover(self::THUMB_EDGE, self::THUMB_EDGE)
            ->encode(new WebpEncoder(quality: 75));

        $uuid = (string) Str::uuid();
        $displayPath = "recipes/{$uuid}_display.webp";
        $thumbPath = "recipes/{$uuid}_thumb.webp";

        $this->writePair($displayPath, $display, $thumbPath, $thumb);

        return [
            'image_path' => $displayPath,
            'image_thumb_path' => $thumbPath,
        ];
    }

    /**
     * Store a migrated Wasfatna image preserving its exact relative filename
     * under `recipes/<filename>` so `food.syrian.zone/storage/recipes/<file>`
     * 301-redirects directly to `<R2_PUBLIC_BASE>/recipes/<file>` with zero
     * broken image URLs, plus a companion thumbnail.
     *
     * @return array{image_path: string, image_thumb_path: string}
     */
    public function storeLegacyFile(string $localPath, string $legacyFilename): array
    {
        $cleanFilename = basename(str_replace('\\', '/', $legacyFilename));
        if ($cleanFilename === '' || str_contains($cleanFilename, '..')) {
            throw new \InvalidArgumentException("Invalid legacy filename: {$legacyFilename}");
        }

        $bytes = @file_get_contents($localPath);
        if (! is_string($bytes) || $bytes === '') {
            throw new \RuntimeException("Missing legacy image file: {$localPath}");
        }

        $displayPath = "recipes/{$cleanFilename}";
        $stem = pathinfo($cleanFilename, PATHINFO_FILENAME);
        $thumbPath = "recipes/{$stem}_thumb.webp";

        $disk = $this->disk();
        if (! $disk->exists($displayPath)) {
            if ($disk->put($displayPath, $bytes) !== true) {
                throw new \RuntimeException("Failed writing {$displayPath}");
            }
        }

        if (! $disk->exists($thumbPath)) {
            try {
                $image = ImageSanitizer::load($bytes, self::DISPLAY_EDGE);
                $thumb = (string) $image->cover(self::THUMB_EDGE, self::THUMB_EDGE)
                    ->encode(new WebpEncoder(quality: 75));
                unset($image);
                $disk->put($thumbPath, $thumb);
            } catch (\Throwable) {
                $thumbPath = $displayPath;
            }
        }

        return [
            'image_path' => $displayPath,
            'image_thumb_path' => $thumbPath,
        ];
    }

    public function delete(?string $imagePath, ?string $thumbPath = null): void
    {
        $paths = array_values(array_unique(array_filter(
            [$imagePath, $thumbPath],
            fn (?string $p): bool => is_string($p) && str_starts_with($p, 'recipes/'),
        )));

        if ($paths !== []) {
            MediaStore::delete(Recipe::mediaDisk(), $paths);
        }
    }

    private function writePair(string $displayPath, string $display, string $thumbPath, string $thumb): void
    {
        $disk = $this->disk();
        $written = [];

        try {
            if ($disk->put($displayPath, $display) !== true) {
                throw new \RuntimeException("Failed writing {$displayPath}");
            }
            $written[] = $displayPath;

            if ($disk->put($thumbPath, $thumb) !== true) {
                throw new \RuntimeException("Failed writing {$thumbPath}");
            }
            $written[] = $thumbPath;
        } catch (\Throwable $e) {
            if ($written !== []) {
                $disk->delete($written);
            }
            throw $e;
        }
    }

    private function disk(): Filesystem
    {
        return Storage::disk(Recipe::mediaDisk());
    }
}
