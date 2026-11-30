<?php

namespace App\Services\Polls;

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\DailyScore;
use App\Models\Poll;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;

/**
 * Finding polls, their categories and candidates for the pages and the JSON
 * API. Writes go through PollEditor.
 */
class PollDirectory
{
    /**
     * Every poll, or only the running ones.
     *
     * @return Collection<int, Poll>
     */
    public function list(bool $includeInactive): Collection
    {
        return $includeInactive ? Poll::all() : Poll::where('is_active', true)->get();
    }

    /**
     * Every poll with its `candidates_count`, for the management lists.
     * `$latest` orders newest first; otherwise in table order.
     *
     * @return Collection<int, Poll>
     */
    public function withCandidateCounts(bool $latest = false): Collection
    {
        $query = Poll::withCount('candidates');

        return ($latest ? $query->latest() : $query)->get();
    }

    /**
     * The running polls, oldest first, with only the given columns.
     *
     * @param  list<string>  $columns
     * @return Collection<int, Poll>
     */
    public function active(array $columns = ['*']): Collection
    {
        return Poll::where('is_active', true)->orderBy('created_at')->get($columns);
    }

    /**
     * A poll by its UUID or its slug.
     *
     * @param  list<string>  $columns
     *
     * @throws ModelNotFoundException
     */
    public function findOrFailByIdOrSlug(string $idOrSlug, array $columns = ['*']): Poll
    {
        return Poll::idOrSlug($idOrSlug)->firstOrFail($columns);
    }

    /**
     * The core tier-list poll (it backs /tierlist).
     *
     * @throws ModelNotFoundException
     */
    public function coreOrFail(): Poll
    {
        return Poll::where('slug', Poll::coreSlug())->firstOrFail();
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findOrFail(int|string $id): Poll
    {
        return Poll::findOrFail($id);
    }

    /**
     * A poll's scores for one vote day.
     *
     * @return Collection<int, DailyScore>
     */
    public function scoresOn(Poll $poll, CarbonInterface $day): Collection
    {
        return DailyScore::where('poll_id', $poll->id)->where('day', $day)->get();
    }

    /**
     * A poll's categories in order.
     *
     * @return Collection<int, CandidateGroup>
     */
    public function groupsOf(int|string $pollId): Collection
    {
        return CandidateGroup::where('poll_id', $pollId)->orderBy('sort_order')->get();
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findGroupOrFail(int|string $id): CandidateGroup
    {
        return CandidateGroup::findOrFail($id);
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findCandidateOrFail(int|string $id): Candidate
    {
        return Candidate::findOrFail($id);
    }
}
