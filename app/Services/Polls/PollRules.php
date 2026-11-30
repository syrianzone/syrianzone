<?php

namespace App\Services\Polls;

use Illuminate\Validation\Rule;

/**
 * Validation rules and vocabulary for poll candidate listings.
 *
 * The legacy leaderboard, the tier-list pages and the public API all filter
 * candidates by the same status set, and the set is not the column's set:
 * `former` is the public name for the `archived` column value. Defined once so
 * a filter cannot validate on one surface and 422 on another.
 */
final class PollRules
{
    /** Canonical filters: the public vocabulary. */
    public const STATUSES = ['active', 'former', 'all'];

    /** The stored `candidates.status` value the public calls "former". */
    public const DB_STATUS_ALIAS = 'archived';

    /**
     * The query-string status filter. The alias is accepted as an alias, never
     * as a separate value.
     *
     * @return array<int, mixed>
     */
    public function statusFilter(): array
    {
        return ['sometimes', 'string', Rule::in([...self::STATUSES, self::DB_STATUS_ALIAS])];
    }

    /**
     * The status filter as a request's whole rule set.
     *
     * @return array<string, mixed>
     */
    public function statusFilters(): array
    {
        return ['status' => $this->statusFilter()];
    }

    public static function normalizeStatus(string $status): string
    {
        return $status === self::DB_STATUS_ALIAS ? 'former' : $status;
    }

    /**
     * A new poll.
     *
     * @return array<string, string>
     */
    public function poll(): array
    {
        return [
            'title' => 'required|string|max:200',
            'slug' => 'required|string|max:100|alpha_dash|unique:polls,slug',
            'timezone' => 'nullable|string|max:64|timezone',
            'is_active' => 'boolean',
        ];
    }

    /**
     * An edit to a poll; its slug stays unique among the others.
     *
     * @return array<string, string>
     */
    public function pollUpdate(int|string $id): array
    {
        return [
            'title' => 'sometimes|string|max:200',
            'slug' => 'sometimes|string|max:100|alpha_dash|unique:polls,slug,'.$id,
            'timezone' => 'nullable|string|max:64|timezone',
            'is_active' => 'boolean',
        ];
    }

    /**
     * A tier-list ballot: the poll, the tiers and the device it came from.
     *
     * @return array<string, string>
     */
    public function ballot(): array
    {
        return [
            'pollSlug' => 'required|string',
            'tiers' => 'required|array',
            'deviceId' => 'required|string|min:8',
        ];
    }

    /**
     * A new candidate.
     *
     * @return array<string, mixed>
     */
    public function candidate(): array
    {
        return [
            'poll_id' => 'required|exists:polls,id',
            'candidate_group_id' => 'nullable|exists:candidate_groups,id',
            'name' => 'required|string|max:255',
            'title' => 'nullable|string|max:255',
            'x_handle' => ['nullable', 'string', 'regex:/^@?[A-Za-z0-9_]{1,15}$/'],
            'image_url' => 'nullable|string',
            'category' => 'nullable|string',
        ];
    }

    /**
     * An edit to a candidate.
     *
     * @return array<string, mixed>
     */
    public function candidateUpdate(): array
    {
        return [
            'candidate_group_id' => 'nullable|exists:candidate_groups,id',
            'name' => 'string|max:255',
            'title' => 'nullable|string|max:255',
            'x_handle' => ['nullable', 'string', 'regex:/^@?[A-Za-z0-9_]{1,15}$/'],
            'image_url' => 'nullable|string',
            'category' => 'nullable|string',
            'sort' => 'integer',
        ];
    }

    /**
     * Archiving a candidate: when the term ended, why, and who took over (not
     * the candidate itself).
     *
     * @return array<string, string>
     */
    public function candidateArchive(int|string $id): array
    {
        return [
            'term_ended_at' => 'nullable|date',
            'archive_reason' => 'nullable|string|max:200',
            'successor_id' => 'nullable|exists:candidates,id|different:'.$id,
        ];
    }

    /**
     * Listing a poll's categories.
     *
     * @return array<string, string>
     */
    public function groupList(): array
    {
        return ['poll_id' => 'required|exists:polls,id'];
    }

    /**
     * A new category.
     *
     * @return array<string, string>
     */
    public function group(): array
    {
        return [
            'poll_id' => 'required|exists:polls,id',
            'name' => 'required|string|max:255',
        ];
    }

    /**
     * Renaming, reordering or enabling a category.
     *
     * @return array<string, string>
     */
    public function groupUpdate(): array
    {
        return [
            'name' => 'sometimes|string|max:255',
            'sort_order' => 'sometimes|integer',
            'is_active' => 'sometimes|boolean',
        ];
    }

    /**
     * A new order for a poll's categories.
     *
     * @return array<string, string>
     */
    public function groupOrder(): array
    {
        return [
            'groups' => 'required|array',
            'groups.*.id' => 'required|exists:candidate_groups,id',
            'groups.*.sort_order' => 'required|integer',
        ];
    }

    /**
     * A date range over a poll's daily scores, optionally for one candidate.
     *
     * @return array<string, string>
     */
    public function scoreFilters(): array
    {
        return [
            'from' => 'nullable|date',
            'to' => 'nullable|date',
            'candidate_id' => 'nullable|uuid',
        ];
    }

    /**
     * A date range over a poll's ballots.
     *
     * @return array<string, string>
     */
    public function ballotFilters(): array
    {
        return [
            'from' => 'nullable|date',
            'to' => 'nullable|date',
        ];
    }
}
