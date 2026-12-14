<?php

namespace App\Services\Polls;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Polls\PollActionException;
use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\GovtOfficial;
use App\Models\Poll;
use App\Services\TierlistLeaderboard;
use App\Support\Auth\Actor;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Every write to a poll, its candidate groups (categories) and its
 * candidates, whichever caller makes it: the dashboard's poll editor (HTTP)
 * or the MCP tools. Each write checks the actor's capability through
 * PollPolicy first, and every change that can move a ranking drops the
 * poll's cached leaderboard.
 *
 * Callers validate their own input; the attributes reaching here are already
 * checked and shaped.
 */
final class PollEditor
{
    public function __construct(
        private readonly PollPolicy $policy,
        private readonly TierlistLeaderboard $leaderboard,
    ) {}

    // ── Polls ──────────────────────────────────────────────────────────

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createPoll(Actor $actor, array $attributes): Poll
    {
        $this->policy->authorize($actor, PollPolicy::CREATE);

        // fresh(): the row as stored, with the columns the database fills.
        return Poll::create([
            'id' => (string) Str::uuid(),
            'timezone' => Poll::defaultTimezone(),
            'is_active' => true,
            ...$attributes,
        ])->fresh();
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PollActionException<403> corePollRename
     */
    public function updatePoll(Actor $actor, Poll $poll, array $attributes): Poll
    {
        $this->policy->authorize($actor, PollPolicy::EDIT);

        // Renaming the core poll away breaks /tierlist (it is looked up by
        // slug), the same way deleting it would.
        if ($poll->slug === Poll::coreSlug()
            && isset($attributes['slug'])
            && $attributes['slug'] !== Poll::coreSlug()) {
            throw PollActionException::corePollRename();
        }

        $poll->update($attributes);

        return $poll;
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PollActionException<403> corePollDelete
     */
    public function deletePoll(Actor $actor, Poll $poll): void
    {
        $this->policy->authorize($actor, PollPolicy::DELETE);

        if ($poll->slug === Poll::coreSlug()) {
            throw PollActionException::corePollDelete();
        }

        $poll->delete();
    }

    // ── Candidate groups (categories) ──────────────────────────────────

    /**
     * @param  array{poll_id: string, name: string}  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createGroup(Actor $actor, array $attributes): CandidateGroup
    {
        $this->policy->authorize($actor, PollPolicy::CREATE);

        $group = CandidateGroup::create([
            ...$attributes,
            'sort_order' => (CandidateGroup::where('poll_id', $attributes['poll_id'])->max('sort_order') ?? -1) + 1,
        ]);

        $this->forgetLeaderboard($group->poll_id);

        return $group->fresh();
    }

    /**
     * Rename, reorder, or enable/disable a category.
     *
     * `is_active = false` is the non-destructive alternative to deleting it:
     * the category and its candidates stay, but it leaves the public tierlist,
     * the leaderboard and the vote path. A disabled category also stops being
     * the default one, since "default" means "what a guest lands on".
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function updateGroup(Actor $actor, CandidateGroup $group, array $attributes): CandidateGroup
    {
        $this->policy->authorize($actor, PollPolicy::EDIT);

        if (array_key_exists('is_active', $attributes) && $attributes['is_active'] === false) {
            $attributes['is_default'] = false;
        }

        $group->update($attributes);

        $this->forgetLeaderboard($group->poll_id);

        return $group;
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteGroup(Actor $actor, CandidateGroup $group): void
    {
        $this->policy->authorize($actor, PollPolicy::DELETE);

        $pollId = $group->poll_id;
        $group->delete();

        $this->forgetLeaderboard($pollId);
    }

    /**
     * @param  list<array{id: string, sort_order: int}>  $order
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorderGroups(Actor $actor, array $order): void
    {
        $this->policy->authorize($actor, PollPolicy::EDIT);

        $pollIds = CandidateGroup::whereIn('id', array_column($order, 'id'))->pluck('poll_id')->unique();

        if ($pollIds->count() > 1) {
            throw ValidationException::withMessages(['groups' => 'All groups must belong to the same poll.']);
        }

        foreach ($order as $item) {
            CandidateGroup::where('id', $item['id'])->update(['sort_order' => $item['sort_order']]);
        }

        $this->forgetLeaderboard($pollIds->first());
    }

    /**
     * @throws ActionNotAllowed<403> missing
     * @throws PollActionException<422> inactiveDefault
     */
    public function setDefaultGroup(Actor $actor, CandidateGroup $group): CandidateGroup
    {
        $this->policy->authorize($actor, PollPolicy::EDIT);

        if (! $group->isActive()) {
            throw PollActionException::inactiveDefault();
        }

        CandidateGroup::where('poll_id', $group->poll_id)->update(['is_default' => false]);
        $group->update(['is_default' => true]);

        $this->forgetLeaderboard($group->poll_id);

        return $group;
    }

    // ── Candidates ─────────────────────────────────────────────────────

    /**
     * A candidate, with the defaults every caller has always used unless it
     * passes its own (`id`, `category`, `sort`).
     *
     * @param  array<string, mixed>  $attributes  must include `poll_id`
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PollActionException<422> groupOfAnotherPoll
     */
    public function createCandidate(Actor $actor, array $attributes): Candidate
    {
        $this->policy->authorize($actor, PollPolicy::CREATE);
        $this->assertGroupOfPoll($attributes['candidate_group_id'] ?? null, $attributes['poll_id'] ?? null);

        if (array_key_exists('govt_official_id', $attributes)) {
            $rawOfficialId = $attributes['govt_official_id'];
            $attributes['govt_official_id'] = is_string($rawOfficialId) && trim($rawOfficialId) !== ''
                ? trim($rawOfficialId)
                : null;
        }

        $newOfficialId = $attributes['govt_official_id'] ?? null;

        $candidate = DB::transaction(function () use ($attributes, $newOfficialId): Candidate {
            if ($newOfficialId !== null) {
                $this->clearDisplacedCandidateLinks($newOfficialId, null);
            }

            $candidate = Candidate::create([
                'id' => (string) Str::uuid(),
                'category' => 'minister',
                'sort' => 0,
                ...$attributes,
            ]);

            if ($newOfficialId !== null) {
                $this->syncOfficialCandidateLink($candidate);
            }

            return $candidate;
        });

        $this->forgetLeaderboard($candidate->poll_id);

        return $candidate->fresh(['group', ...Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS]);
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     * @throws PollActionException<422> groupOfAnotherPoll
     */
    public function updateCandidate(Actor $actor, Candidate $candidate, array $attributes): Candidate
    {
        $this->policy->authorize($actor, PollPolicy::EDIT);
        $this->assertGroupOfPoll($attributes['candidate_group_id'] ?? null, $candidate->poll_id);

        $syncOfficial = array_key_exists('govt_official_id', $attributes);
        if ($syncOfficial) {
            $rawOfficialId = $attributes['govt_official_id'];
            $attributes['govt_official_id'] = is_string($rawOfficialId) && trim($rawOfficialId) !== ''
                ? trim($rawOfficialId)
                : null;
        }

        DB::transaction(function () use ($candidate, $attributes, $syncOfficial): void {
            if ($syncOfficial && $attributes['govt_official_id'] !== null) {
                $this->clearDisplacedCandidateLinks($attributes['govt_official_id'], $candidate->id);
            }

            $candidate->update($attributes);

            if ($syncOfficial) {
                $this->syncOfficialCandidateLink($candidate);
            }
        });

        $this->forgetLeaderboard($candidate->poll_id);

        return $candidate->fresh(['group', ...Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS]);
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteCandidate(Actor $actor, Candidate $candidate): void
    {
        $this->policy->authorize($actor, PollPolicy::DELETE);

        $pollId = $candidate->poll_id;
        $candidate->delete();

        $this->forgetLeaderboard($pollId);
    }

    /**
     * Archive a candidate who left office. The term ends today unless given,
     * and a named successor whose term has no start yet starts it that day.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function archiveCandidate(
        Actor $actor,
        Candidate $candidate,
        ?string $termEndedAt = null,
        ?string $reason = null,
        ?string $successorId = null,
    ): Candidate {
        $this->policy->authorize($actor, PollPolicy::EDIT);

        $termEnd = $termEndedAt ?? now()->toDateString();

        $candidate->update([
            'status' => 'archived',
            'term_ended_at' => $termEnd,
            'archive_reason' => $reason,
            'successor_id' => $successorId,
        ]);

        if ($successorId !== null && $successorId !== '') {
            $successor = Candidate::find($successorId);
            if ($successor !== null && ! $successor->term_started_at) {
                $successor->update(['term_started_at' => $termEnd]);
            }
        }

        $this->forgetLeaderboard($candidate->poll_id);

        return $candidate->fresh();
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function restoreCandidate(Actor $actor, Candidate $candidate): Candidate
    {
        $this->policy->authorize($actor, PollPolicy::EDIT);

        $candidate->update([
            'status' => 'active',
            'term_ended_at' => null,
            'archive_reason' => null,
            'successor_id' => null,
        ]);

        $this->forgetLeaderboard($candidate->poll_id);

        return $candidate->fresh();
    }

    /**
     * A candidate's category must be one of its own poll's: another poll's
     * category would file the candidate under a board it is not on.
     *
     * @throws PollActionException<422> groupOfAnotherPoll
     */
    private function assertGroupOfPoll(mixed $groupId, mixed $pollId): void
    {
        if ($groupId === null || $groupId === '') {
            return;
        }

        if (! CandidateGroup::where('id', $groupId)->where('poll_id', $pollId)->exists()) {
            throw PollActionException::groupOfAnotherPoll();
        }
    }

    private function clearDisplacedCandidateLinks(string $officialId, ?string $exceptCandidateId): void
    {
        Candidate::query()
            ->where('govt_official_id', $officialId)
            ->when($exceptCandidateId !== null, fn ($q) => $q->whereKeyNot($exceptCandidateId))
            ->update(['govt_official_id' => null]);

        $displacedCandidateId = GovtOfficial::query()
            ->whereKey($officialId)
            ->value('candidate_id');

        if ($displacedCandidateId !== null && $displacedCandidateId !== $exceptCandidateId) {
            Candidate::query()
                ->whereKey($displacedCandidateId)
                ->update(['govt_official_id' => null]);
        }
    }

    private function syncOfficialCandidateLink(Candidate $candidate): void
    {
        GovtOfficial::query()
            ->where('candidate_id', $candidate->id)
            ->when($candidate->govt_official_id !== null, fn ($q) => $q->whereKeyNot($candidate->govt_official_id))
            ->update(['candidate_id' => null]);

        if ($candidate->govt_official_id === null) {
            return;
        }

        GovtOfficial::query()
            ->whereKey($candidate->govt_official_id)
            ->update(['candidate_id' => $candidate->id]);
    }

    /**
     * The leaderboard payload is cached per poll and status for a minute. A
     * change to a category or a candidate has to drop it, or the old ranks
     * would show until the TTL expires.
     */
    private function forgetLeaderboard(?string $pollId): void
    {
        if ($pollId === null) {
            return;
        }

        $poll = Poll::find($pollId);

        if ($poll !== null) {
            $this->leaderboard->forgetCache($poll);
        }
    }
}
