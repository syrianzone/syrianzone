<?php

namespace App\Services\Contributors;

use App\Models\Contribution;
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
     * A page of contributors, each as the API answers it.
     *
     * @return LengthAwarePaginator<int, array{id: int, name: string, avatar_url: string|null, profile_url: string|null, total_contributions: int, created_at: string|null, updated_at: string|null}>
     */
    public function paginate(): LengthAwarePaginator
    {
        return Contributor::orderBy('total_contributions', 'desc')
            ->paginate(20)
            ->through(fn (Contributor $contributor) => self::present($contributor));
    }

    /**
     * One contributor with their contributions.
     *
     * @return array{id: int, name: string, avatar_url: string|null, profile_url: string|null, total_contributions: int, created_at: string|null, updated_at: string|null, contributions: list<array{id: int, contributor_id: int, type: string, description: string|null, repository: string, url: string|null, date: string, created_at: string|null, updated_at: string|null}>}
     *
     * @throws ModelNotFoundException
     */
    public function findWithContributionsOrFail(mixed $id): array
    {
        $contributor = Contributor::with('contributions')->findOrFail($id);

        return self::present($contributor) + [
            'contributions' => $contributor->contributions->map(fn (Contribution $contribution) => [
                'id' => $contribution->id,
                'contributor_id' => $contribution->contributor_id,
                'type' => $contribution->type,
                'description' => $contribution->description,
                'repository' => $contribution->repository,
                'url' => $contribution->url,
                'date' => $contribution->date,
                'created_at' => $contribution->created_at?->toJSON(),
                'updated_at' => $contribution->updated_at?->toJSON(),
            ])->values()->all(),
        ];
    }

    /**
     * @return array{id: int, name: string, avatar_url: string|null, profile_url: string|null, total_contributions: int, created_at: string|null, updated_at: string|null}
     */
    private static function present(Contributor $contributor): array
    {
        return [
            'id' => $contributor->id,
            'name' => $contributor->name,
            'avatar_url' => $contributor->avatar_url,
            'profile_url' => $contributor->profile_url,
            'total_contributions' => (int) $contributor->total_contributions,
            'created_at' => $contributor->created_at?->toJSON(),
            'updated_at' => $contributor->updated_at?->toJSON(),
        ];
    }
}
