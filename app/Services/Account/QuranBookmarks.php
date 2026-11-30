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
     * The user's bookmarks as the API answers them.
     *
     * @return list<array{surah: int, ayah: int, page: int, juz: int, created_at: string|null}>
     */
    public function listFor(int $userId): array
    {
        return $this->forUser($userId)->map(fn (QuranBookmark $bookmark) => self::present($bookmark))->values()->all();
    }

    /**
     * Bookmarks an ayah, or updates the page and juz of an existing bookmark.
     *
     * @param  array{surah: int|string, ayah: int|string, page: int|string, juz: int|string}  $bookmark
     * @return array{surah: int, ayah: int, page: int, juz: int, created_at: string|null}
     */
    public function save(int $userId, array $bookmark): array
    {
        return self::present(QuranBookmark::updateOrCreate(
            ['user_id' => $userId, 'surah' => $bookmark['surah'], 'ayah' => $bookmark['ayah']],
            ['page' => $bookmark['page'], 'juz' => $bookmark['juz']],
        ));
    }

    /**
     * @return array{surah: int, ayah: int, page: int, juz: int, created_at: string|null}
     */
    private static function present(QuranBookmark $bookmark): array
    {
        return [
            'surah' => $bookmark->surah,
            'ayah' => $bookmark->ayah,
            'page' => $bookmark->page,
            'juz' => $bookmark->juz,
            // As Eloquent serialised it before this had a presenter.
            'created_at' => $bookmark->created_at?->toJSON(),
        ];
    }

    public function remove(int $userId, int $surah, int $ayah): void
    {
        QuranBookmark::where('user_id', $userId)
            ->where('surah', $surah)
            ->where('ayah', $ayah)
            ->delete();
    }
}
