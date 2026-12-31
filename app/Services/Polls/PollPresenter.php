<?php

namespace App\Services\Polls;

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\Poll;

/**
 * The shapes the Polls MCP tools return for a poll, a category and a
 * candidate.
 */
final class PollPresenter
{
    /**
     * A poll with its `candidates_count` loaded.
     *
     * @return array<string, mixed>
     */
    public function poll(Poll $poll): array
    {
        return [
            'id' => $poll->id,
            'slug' => $poll->slug,
            'title' => $poll->title,
            'timezone' => $poll->safeTimezone(),
            'is_active' => (bool) $poll->is_active,
            'candidates_count' => (int) ($poll->candidates_count ?? 0),
            'updated_at' => $poll->updated_at?->toIso8601String(),
        ];
    }

    /**
     * A category with its `candidates_count` loaded.
     *
     * @return array<string, mixed>
     */
    public function group(CandidateGroup $group): array
    {
        return [
            'id' => $group->id,
            'name' => $group->name,
            'key' => $group->key,
            'sort_order' => (int) ($group->sort_order ?? 0),
            'is_default' => (bool) $group->is_default,
            'is_active' => (bool) $group->is_active,
            'candidates_count' => (int) ($group->candidates_count ?? 0),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function candidate(Candidate $candidate): array
    {
        $candidate->loadMissing(['group', ...Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS]);

        return [
            'id' => $candidate->id,
            'poll_id' => $candidate->poll_id,
            'candidate_group_id' => $candidate->candidate_group_id,
            'govt_official_id' => $candidate->govt_official_id,
            'group_name' => $candidate->group?->name,
            'group_key' => $candidate->group?->key,
            'name' => $candidate->name,
            'title' => $candidate->title,
            'x_handle' => $candidate->resolvedXHandle(),
            'image_url' => $candidate->resolvedImageUrl(),
            'category' => $candidate->category,
            'sort' => (int) ($candidate->sort ?? 0),
            'status' => $candidate->status ?? 'active',
            'term_started_at' => $candidate->term_started_at?->toDateString(),
            'term_ended_at' => $candidate->term_ended_at?->toDateString(),
            'archive_reason' => $candidate->archive_reason,
            'successor_id' => $candidate->successor_id,
        ];
    }
}
