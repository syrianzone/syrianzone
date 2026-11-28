<?php

namespace App\Models\Concerns;

use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/**
 * Generated slugs that never collide, for models with a unique `slug` column.
 *
 * For slugs the admin did not type: a typed slug is validated as unique and
 * refused with a 422 instead. Without this, a second record with the same
 * name produced the same slug and failed on the unique index with a 500.
 */
trait HasUniqueSlug
{
    /** The `slug` column's length. */
    public const SLUG_MAX_LENGTH = 255;

    /** Inserts tried before a slug conflict is given up on. */
    public const SLUG_INSERT_ATTEMPTS = 5;

    /**
     * The base slug, or base-2, base-3, ... until one no row uses. The base is
     * shortened so the suffix always fits in the column.
     */
    public static function uniqueSlug(string $base): string
    {
        $base = rtrim(substr($base, 0, self::SLUG_MAX_LENGTH), '-');
        $slug = $base;
        $suffix = 2;

        while (static::query()->where('slug', $slug)->exists()) {
            $tail = '-'.$suffix++;
            $slug = rtrim(substr($base, 0, self::SLUG_MAX_LENGTH - strlen($tail)), '-').$tail;
        }

        return $slug;
    }

    /**
     * Create a record with this slug. A typed slug is used as given; a
     * generated one is made unique, and if a concurrent request takes it
     * between the check and the insert, the next free suffix is tried. Each
     * attempt runs in its own savepoint, so a lost race inside a surrounding
     * transaction rolls back only that attempt.
     *
     * @param  array<string, mixed>  $attributes
     */
    public static function createWithUniqueSlug(string $slug, bool $generated, array $attributes): static
    {
        if (! $generated) {
            return static::create(['slug' => $slug] + $attributes);
        }

        for ($attempt = 1; ; $attempt++) {
            $candidate = static::uniqueSlug($slug);

            try {
                return DB::transaction(fn () => static::create(['slug' => $candidate] + $attributes));
            } catch (UniqueConstraintViolationException $e) {
                if ($attempt >= self::SLUG_INSERT_ATTEMPTS) {
                    throw $e;
                }
            }
        }
    }
}
