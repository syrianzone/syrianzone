<?php

namespace App\Services\Account;

use App\Models\QuranBookmark;
use Illuminate\Database\Eloquent\Collection;

/**
 * A user's ayah bookmarks: one per (surah, ayah), newest first.
 */
class QuranBookmarks
{
    /** Most bookmarks the reader loads. */
    public const LIMIT = 200;

    /**
     * @return Collection<int, QuranBookmark>
     */
    public function forUser(int $userId): Collection
    {
        return QuranBookmark::where('user_id', $userId)
            ->orderByDesc('created_at')
            ->limit(self::LIMIT)
            ->get(['surah', 'ayah', 'page', 'juz', 'created_at']);
    }

    /**
     * Bookmarks an ayah, or updates the page and juz of an existing bookmark.
     *
     * @param  array{surah: int|string, ayah: int|string, page: int|string, juz: int|string}  $bookmark
     */
    public function save(int $userId, array $bookmark): void
    {
        QuranBookmark::updateOrCreate(
            ['user_id' => $userId, 'surah' => $bookmark['surah'], 'ayah' => $bookmark['ayah']],
            ['page' => $bookmark['page'], 'juz' => $bookmark['juz']],
        );
    }

    public function remove(int $userId, int $surah, int $ayah): void
    {
        QuranBookmark::where('user_id', $userId)
            ->where('surah', $surah)
            ->where('ayah', $ayah)
            ->delete();
    }
}
