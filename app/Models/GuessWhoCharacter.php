<?php

namespace App\Models;

use App\Support\MediaStore;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class GuessWhoCharacter extends Model
{
    use HasFactory;

    protected $table = 'guess_who_characters';

    protected $fillable = [
        'category_id',
        'name_ar',
        'name_en',
        'image_path',
        'attributes',
        'is_active',
    ];

    protected $casts = [
        'attributes' => 'array',
        'is_active' => 'boolean',
    ];

    protected $appends = [
        'image_url',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(GuessWhoCategory::class, 'category_id');
    }

    public function getImageUrlAttribute(): string
    {
        return self::resolveImageUrl($this->image_path);
    }

    /**
     * Resolve the configured media disk, falling back to `public` when `r2` is
     * selected without a bucket or when the configured disk does not exist.
     */
    public static function mediaDisk(): string
    {
        $disk = (string) config('filesystems.media_disk', 'public');

        if ($disk === 'r2' && empty(config('filesystems.disks.r2.bucket'))) {
            return 'public';
        }

        return config("filesystems.disks.{$disk}") ? $disk : 'public';
    }

    /**
     * Resolve a stored character image path to a browser-usable URL.
     * Preserves full URLs and leading-slash paths (`/storage/...`, `/images/...`),
     * and maps relative keys onto R2 or `/storage/...` based on `media_disk`.
     */
    public static function resolveImageUrl(?string $path): string
    {
        if (! $path) {
            return '';
        }

        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://') || str_starts_with($path, '/')) {
            return $path;
        }

        $relative = ltrim($path, '/');

        if (self::mediaDisk() === 'r2') {
            $r2Url = rtrim((string) config('filesystems.disks.r2.url', ''), '/');

            return $r2Url !== '' ? "{$r2Url}/{$relative}" : Storage::disk('r2')->url($relative);
        }

        return '/storage/'.$relative;
    }

    /**
     * The disk and the key of a stored character image, or null when the path
     * does not name a file of ours under `guesswho/`. A relative key, a
     * `/storage/...` path and a URL on any host of the media store name one.
     * Two paths name the same file when this result is equal.
     *
     * @return array{0: string, 1: string}|null
     */
    public static function storedImage(?string $path): ?array
    {
        if (! $path) {
            return null;
        }

        $diskName = self::mediaDisk();
        $key = $path;

        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://')) {
            // Any host of the media store: a row keeps the URL it was written with.
            $host = parse_url($path, PHP_URL_HOST);
            if (! is_string($host) || ! in_array(strtolower($host), MediaStore::hosts(), true)) {
                return null;
            }
            $diskName = 'r2';
            $key = ltrim((string) parse_url($path, PHP_URL_PATH), '/');
        } elseif (str_starts_with($path, '/storage/')) {
            $diskName = 'public';
            $key = substr($path, strlen('/storage/'));
        } elseif (str_starts_with($path, '/')) {
            return null;
        }

        return str_starts_with($key, 'guesswho/') ? [$diskName, $key] : null;
    }

    /**
     * Best-effort delete of a stored character image from its owning disk.
     */
    public static function deleteStoredImage(?string $path): void
    {
        $stored = self::storedImage($path);
        if ($stored === null) {
            return;
        }
        [$diskName, $key] = $stored;

        try {
            $disk = Storage::disk($diskName);
            if ($disk->exists($key)) {
                $disk->delete($key);
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
