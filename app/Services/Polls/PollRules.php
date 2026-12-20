<?php

namespace App\Services\Polls;

use App\Support\Validation\PartialRules;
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

    /** The tiers of a ballot, best first. */
    public const TIERS = ['S', 'A', 'B', 'C', 'D', 'F'];

    /** Far above any roster; it only bounds what one request can make the server read. */
    private const MAX_TIER_ITEMS = 500;

    /**
     * Schemes an image address may use: a web URL, or a path on this site (the
     * shipped portraits). Anything else with a scheme (`javascript:`, `data:`)
     * and protocol-relative addresses are refused.
     */
    private const IMAGE_URL_PATTERN = '/^(https?:\/\/|(?!\/\/)(?![A-Za-z][A-Za-z0-9+.\-]*:))/';

    /**
     * A tier-list ballot: the tiers, each a list of `{candidateId, pos}` as the
     * tier board sends it, and the device it came from.
     *
     * @return array<string, mixed>
     */
    public function ballot(): array
    {
        return [
            'tiers' => ['required', 'array:'.implode(',', self::TIERS)],
            'tiers.*' => ['array', 'list', 'max:'.self::MAX_TIER_ITEMS],
            'tiers.*.*' => ['array'],
            'tiers.*.*.candidateId' => ['required', 'uuid'],
            'tiers.*.*.pos' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:'.self::MAX_TIER_ITEMS],
            'deviceId' => 'required|string|min:8|max:128',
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
            'govt_official_id' => ['nullable', 'string', 'uuid', 'exists:govt_officials,id'],
            'name' => 'required|string|max:255',
            'title' => 'nullable|string|max:255',
            'x_handle' => ['nullable', 'string', 'regex:/^@?[A-Za-z0-9_]{1,15}$/'],
            'image_url' => $this->imageUrl(),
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
            'govt_official_id' => ['nullable', 'string', 'uuid', 'exists:govt_officials,id'],
            'name' => 'string|max:255',
            'title' => 'nullable|string|max:255',
            'x_handle' => ['nullable', 'string', 'regex:/^@?[A-Za-z0-9_]{1,15}$/'],
            'image_url' => $this->imageUrl(),
            'category' => 'nullable|string',
            'sort' => 'integer',
        ];
    }

    /**
     * @return list<string>
     */
    private function imageUrl(): array
    {
        return ['nullable', 'string', 'max:2048', 'regex:'.self::IMAGE_URL_PATTERN];
    }

    /**
     * Archiving candidate `$id`: when the term ended, why, and who took over
     * (not the candidate itself).
     *
     * @return array<string, mixed>
     */
    public function candidateArchive(int|string $id): array
    {
        return $this->archiveFields(Rule::notIn([(string) $id]));
    }

    /**
     * The archive fields, with the rule that keeps the successor from being
     * the candidate itself: the route id over HTTP, the sent `id` for agents.
     *
     * @return array<string, mixed>
     */
    private function archiveFields(mixed $notItself): array
    {
        return [
            'term_ended_at' => 'nullable|date',
            'archive_reason' => 'nullable|string|max:200',
            'successor_id' => ['nullable', 'exists:candidates,id', $notItself],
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

    /**
     * Filtering the poll list an agent reads.
     *
     * @return array<string, mixed>
     */
    public function pollFilters(): array
    {
        return ['only_active' => 'sometimes|boolean'];
    }

    /**
     * Naming one poll by its UUID or its slug.
     *
     * @return array<string, mixed>
     */
    public function pollRef(): array
    {
        return ['poll' => 'required|string|max:128'];
    }

    /**
     * An agent's edit to a poll: the poll by UUID or slug, and any fields to change.
     *
     * @return array<string, mixed>
     */
    public function agentPollUpdate(?string $idOrSlug = null): array
    {
        $id = $idOrSlug !== null && $idOrSlug !== ''
            ? \App\Models\Poll::idOrSlug($idOrSlug)->value('id')
            : null;

        return [
            ...$this->pollRef(),
            'title' => 'sometimes|string|max:200',
            'slug' => ['sometimes', 'string', 'max:100', 'alpha_dash', Rule::unique('polls', 'slug')->ignore($id)],
            'timezone' => 'nullable|string|max:64|timezone',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Naming one candidate group.
     *
     * @return array<string, mixed>
     */
    public function groupRef(): array
    {
        return ['id' => 'required|string|max:64'];
    }

    /**
     * An agent's new candidate group: the poll by UUID or slug and the group name.
     *
     * @return array<string, mixed>
     */
    public function agentGroup(): array
    {
        return [
            ...$this->pollRef(),
            'name' => 'required|string|max:255',
        ];
    }

    /**
     * An agent's edit to a candidate group.
     *
     * @return array<string, mixed>
     */
    public function agentGroupUpdate(): array
    {
        return [
            ...$this->groupRef(),
            ...$this->groupUpdate(),
        ];
    }

    /**
     * Filtering one poll's candidates: by status, category (its id or its
     * key) and a name or title search.
     *
     * @return array<string, mixed>
     */
    public function candidateFilters(): array
    {
        return [
            ...$this->pollRef(),
            'status' => $this->statusFilter(),
            'candidate_group_id' => 'sometimes|nullable|string|max:64',
            'group_key' => 'sometimes|nullable|string|max:64',
            'search' => 'sometimes|nullable|string|max:128',
        ];
    }

    /**
     * Naming one candidate.
     *
     * @return array<string, mixed>
     */
    public function candidateRef(): array
    {
        return ['id' => 'required|string|max:64'];
    }

    /**
     * An agent's new candidate: the poll by UUID or slug instead of its id,
     * the candidate fields, its sort order and when its term started.
     *
     * @return array<string, mixed>
     */
    public function agentCandidate(): array
    {
        $candidate = $this->candidate();
        unset($candidate['poll_id']);

        return [
            ...$this->pollRef(),
            ...$candidate,
            'image_url' => $this->agentImageUrl($candidate['image_url']),
            'category' => $this->agentCategory($candidate['category']),
            'sort' => ['sometimes', ...$this->list($this->candidateUpdate()['sort'])],
            ...$this->term(),
        ];
    }

    /**
     * An agent's edit of a candidate: its id, and only the fields to change,
     * term dates, reason and successor included.
     *
     * @return array<string, mixed>
     */
    public function agentCandidateChanges(): array
    {
        $changes = PartialRules::of([...$this->candidateUpdate(), ...$this->term(), ...$this->archiveFields('different:id')]);

        return [
            ...$this->candidateRef(),
            ...$changes,
            'image_url' => $this->agentImageUrl($changes['image_url']),
            'category' => $this->agentCategory($changes['category']),
        ];
    }

    /**
     * An agent archiving a candidate. `different:id` compares the successor
     * with the `id` the agent sends, so a candidate cannot succeed itself.
     *
     * @return array<string, mixed>
     */
    public function agentCandidateArchive(): array
    {
        return [...$this->candidateRef(), ...$this->archiveFields('different:id')];
    }

    /**
     * Messages for the agent rule sets.
     *
     * @return array<string, string>
     */
    public function agentMessages(): array
    {
        return ['successor_id.different' => 'A candidate cannot be their own successor.'];
    }

    /**
     * When a candidate's term started.
     *
     * @return array<string, string>
     */
    private function term(): array
    {
        return ['term_started_at' => 'nullable|date'];
    }

    /**
     * @return list<mixed>
     */
    private function agentImageUrl(mixed $rule): array
    {
        return $this->list($rule);
    }

    /**
     * An agent's legacy category is capped at a group key's length.
     *
     * @return list<mixed>
     */
    private function agentCategory(mixed $rule): array
    {
        return [...$this->list($rule), 'max:64'];
    }

    /**
     * @return list<mixed>
     */
    private function list(mixed $rule): array
    {
        return array_values(is_string($rule) ? explode('|', $rule) : (array) $rule);
    }
}
