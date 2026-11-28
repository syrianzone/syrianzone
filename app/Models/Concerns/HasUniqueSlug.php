<?php

namespace App\Models\Concerns;

/**
 * Turns a generated slug into one no row uses yet, by appending -2, -3, ...
 *
 * For slugs the admin did not type: a typed slug is validated as unique and
 * refused with a 422 instead. Without this, a second record with the same
 * name produced the same slug and failed on the unique index with a 500.
 */
trait HasUniqueSlug
{
    public static function uniqueSlug(string $base): string
    {
        $slug = $base;
        $suffix = 2;

        while (static::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$suffix++;
        }

        return $slug;
    }
}
