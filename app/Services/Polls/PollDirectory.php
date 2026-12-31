<?php

namespace App\Services\Polls;

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\DailyScore;
use App\Models\Poll;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Collection as SupportCollection;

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
     * A poll by its UUID or its slug, as the public may read it: a poll that
     * is not running is not found unless `$includeInactive` (a polls editor,
     * who needs it to switch the poll back on). `$columns` must carry
     * `is_active`.
     *
     * @param  list<string>  $columns
     *
     * @throws ModelNotFoundException
     */
    public function findReadableOrFail(string $idOrSlug, bool $includeInactive, array $columns = ['*']): Poll
    {
        $poll = $this->findOrFailByIdOrSlug($idOrSlug, $columns);

        if (! $poll->is_active && ! $includeInactive) {
            throw (new ModelNotFoundException)->setModel(Poll::class, [$idOrSlug]);
        }

        return $poll;
    }

    /**
     * The ids of a poll's disabled categories: their candidates are not
     * published.
     *
     * @return SupportCollection<int, string>
     */
    public function disabledGroupIds(Poll $poll): SupportCollection
    {
        return $poll->groups()->disabled()->pluck('id');
    }

    /**
     * The ids of the candidates in a poll's disabled categories.
     *
     * @return SupportCollection<int, string>
     */
    public function unpublishedCandidateIds(Poll $poll): SupportCollection
    {
        $groupIds = $this->disabledGroupIds($poll);

        return $groupIds->isEmpty()
            ? $groupIds
            : Candidate::where('poll_id', $poll->id)->whereIn('candidate_group_id', $groupIds)->pluck('id');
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

    /**
     * Every poll with its `candidates_count`, newest first, or only the
     * running ones.
     *
     * @return Collection<int, Poll>
     */
    public function withCandidateCountsNewestFirst(bool $onlyActive): Collection
    {
        return Poll::query()
            ->withCount('candidates')
            ->when($onlyActive, fn ($q) => $q->where('is_active', true))
            ->orderByDesc('created_at')
            ->get();
    }

    /**
     * A poll by its UUID or its slug, or null.
     */
    public function findByIdOrSlug(string $idOrSlug): ?Poll
    {
        return Poll::idOrSlug($idOrSlug)->first();
    }

    /**
     * A poll's categories in order, each with its `candidates_count`.
     *
     * @return Collection<int, CandidateGroup>
     */
    public function groupsWithCandidateCounts(int|string $pollId): Collection
    {
        return CandidateGroup::query()
            ->where('poll_id', $pollId)
            ->withCount('candidates')
            ->orderBy('sort_order')
            ->get();
    }

    /**
     * The category, when it belongs to the poll; otherwise null.
     */
    public function groupOfPoll(int|string $groupId, int|string $pollId): ?CandidateGroup
    {
        $group = CandidateGroup::find($groupId);

        return $group !== null && $group->poll_id === $pollId ? $group : null;
    }

    /**
     * A candidate with its poll, or null.
     */
    public function findCandidate(int|string $id): ?Candidate
    {
        return Candidate::with(['poll', ...Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS])->find($id);
    }

    /**
     * A poll's candidates in sort and name order, with their category,
     * filtered by status (`active`, `former` or `all`), category id or key,
     * and a name or title search.
     *
     * @return Collection<int, Candidate>
     */
    public function candidatesOf(Poll $poll, string $status, ?string $groupId = null, ?string $groupKey = null, ?string $search = null): Collection
    {
        $query = Candidate::query()
            ->with(['group', ...Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS])
            ->where('poll_id', $poll->id)
            ->orderBy('sort')
            ->orderBy('name');

        if ($status === 'active') {
            $query->where('status', 'active');
        } elseif ($status === 'former') {
            $query->where('status', PollRules::DB_STATUS_ALIAS);
        }

        if ($groupId !== null && $groupId !== '') {
            $query->where('candidate_group_id', $groupId);
        }

        if ($groupKey !== null && $groupKey !== '') {
            $query->whereHas('group', fn ($q) => $q->where('key', $groupKey));
        }

        if ($search !== null && $search !== '') {
            $term = '%'.$search.'%';
            $query->where(fn ($q) => $q->where('name', 'like', $term)->orWhere('title', 'like', $term));
        }

        return $query->get();
    }
}
