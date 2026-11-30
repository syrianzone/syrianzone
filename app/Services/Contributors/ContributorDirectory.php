<?php

namespace App\Services\Contributors;

use App\Models\Contributor;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\ModelNotFoundException;

/**
 * The contributors list, most contributions first, and one contributor with
 * their contributions.
 */
class ContributorDirectory
{
    /**
     * @return LengthAwarePaginator<int, Contributor>
     */
    public function paginate(): LengthAwarePaginator
    {
        return Contributor::orderBy('total_contributions', 'desc')->paginate(20);
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findWithContributionsOrFail(mixed $id): Contributor
    {
        return Contributor::with('contributions')->findOrFail($id);
    }
}
