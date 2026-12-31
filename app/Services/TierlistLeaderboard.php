<?php

namespace App\Services;

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\Poll;
use App\Services\Polls\PollRules;
use App\Support\JsonMap;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class TierlistLeaderboard
{
    /**
     * Cache key for one poll + status view. Defined here so every writer that
     * changes a category can invalidate exactly what the readers cached.
     */
    public function cacheKey(Poll $poll, string $status): string
    {
        return "leaderboard:v3:{$poll->id}:{$status}";
    }

    /**
     * Drop every cached leaderboard view of a poll.
     *
     * Called when a category changes (created, renamed, reordered, disabled,
     * deleted). Without it, disabling a category would leave its tab on the
     * leaderboard for the cache TTL — the payload is cached, not rendered.
     */
    public function forgetCache(Poll $poll): void
    {
        foreach (PollRules::STATUSES as $status) {
            Cache::forget($this->cacheKey($poll, $status));
        }
    }

    /**
     * The leaderboard as the pages and the public API serve it, cached for a
     * minute per poll and status. `generated_at` and the history are inside
     * the cached entry, so every viewer in that minute gets the same bytes
     * (and the same ETag).
     *
     * `rankings` holds one ranked list per published category, under the
     * category's `rankingKey`; `history` holds each ranked candidate's daily
     * series, under the candidate id. A disabled category is in neither.
     *
     * @return array{poll: array{id: string, slug: string, title: string, timezone: string, is_active: bool}, status: string, generated_at: string, groups: list<array{id: string, name: string, key: string|null, rankingKey: string, sortOrder: int, isDefault: bool}>, rankings: array<string, list<array{candidateId: string, name: string, title: string|null, xHandle: string|null, imageUrl: string|null, originalUrl: string|null, category: string|null, groupId: string|null, status: string, termStartedAt: string|null, termEndedAt: string|null, archiveReason: string|null, successorId: string|null, votes: int, score: int, avg: float, rank: int}>>, history: array<string, list<array{date: string, votes: int, score: int}>>}
     */
    public function publicPayload(Poll $poll, string $status): array
    {
        return Cache::remember($this->cacheKey($poll, $status), 60, function () use ($poll, $status): array {
            $leaderboard = $this->build($poll, $status);

            $rankings = [];
            foreach ($leaderboard['groups'] as $group) {
                $rankings[$group['rankingKey']] = $leaderboard['rankings'][$group['rankingKey']] ?? [];
            }

            return [
                'poll' => [
                    'id' => (string) $poll->id,
                    'slug' => (string) $poll->slug,
                    'title' => (string) $poll->title,
                    'timezone' => (string) $poll->timezone,
                    'is_active' => (bool) $poll->is_active,
                ],
                'status' => $leaderboard['status'],
                'generated_at' => now()->toIso8601String(),
                'groups' => $leaderboard['groups']->all(),
                'rankings' => JsonMap::of($rankings),
                'history' => JsonMap::of($this->history($poll, $leaderboard['candidates'])),
            ];
        });
    }

    public function build(Poll $poll, string $status = 'active'): array
    {
        $status = PollRules::normalizeStatus($status);
        if (! in_array($status, PollRules::STATUSES, true)) {
            throw ValidationException::withMessages([
                'status' => 'Invalid status. Expected one of: active, former, all (archived is accepted as an alias of former).',
            ]);
        }
        $groups = $poll->groups()->active()->get();
        $candidatesQuery = $poll->candidates()->with(Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS)->orderBy('sort');

        if ($status === 'active') {
            $candidatesQuery->where('status', 'active');
        } elseif ($status === 'former') {
            $candidatesQuery->where('status', 'archived');
        }

        // A disabled category is unpublished: its candidates keep their rows
        // and scores but are ranked nowhere, so they must not reach the
        // rankings, the history series or the X snapshots built from here.
        $candidates = $candidatesQuery
            ->outsideDisabledGroups($poll->groups()->disabled()->pluck('id'))
            ->get()
            ->keyBy('id');
        $scores = $this->scores($poll, $candidates);

        // Groups are published as plain arrays so the client can render one tab
        // per *published* category without re-deriving the ranking key that the
        // legacy aliases in normalizeGroupKey() produce. A disabled category is
        // absent here, which is what hides its tab on the leaderboard.
        $groups = $groups->map(function (CandidateGroup $group) {
            $key = $this->normalizeGroupKey($group->key ?? $group->id);

            return [
                'id' => $group->id,
                'name' => $group->name,
                'key' => $group->key,
                'rankingKey' => $key,
                'sortOrder' => $group->sort_order,
                'isDefault' => (bool) $group->is_default,
            ];
        })->values();

        $rankings = [
            'ministers' => [],
            'governors' => [],
            'security' => [],
            'jolani' => [],
        ];

        foreach ($groups as $group) {
            $key = $group['rankingKey'];
            $rankings[$key] = $scores
                ->filter(fn (array $item) => $item['groupId'] === $group['id'])
                ->values()
                ->map(fn (array $item, int $index) => [...$item, 'rank' => $index + 1])
                ->all();
        }

        return compact('groups', 'candidates', 'rankings', 'status');
    }

    // Only these tierlists are announced. The satirical jolani group and any
    // admin-created group without a key (its snapshot key would fall back to
    // the 36-char group UUID and overflow the group_key column) stay out.
    private const ANNOUNCED_GROUPS = ['ministers', 'governors', 'security'];

    // One snapshot per group: each tierlist is watched, settled, and announced
    // independently. The hash covers only the ordered candidate IDs (FR-002).
    public function snapshot(Poll $poll): array
    {
        $leaderboard = $this->build($poll);
        $groups = $leaderboard['groups']->map(function (array $group) use ($leaderboard) {
            $key = $group['rankingKey'];
            $candidates = collect($leaderboard['rankings'][$key] ?? [])
                ->map(fn (array $candidate) => [
                    'id' => $candidate['candidateId'],
                    'name' => $candidate['name'],
                    'title' => $candidate['title'] ?? null,
                    'x_handle' => $candidate['xHandle'] ?? null,
                    'rank' => $candidate['rank'],
                ])->all();

            return [
                'key' => $key,
                'name' => $group['name'],
                'hash' => hash('sha256', json_encode([
                    'version' => 2,
                    'key' => $key,
                    'candidate_ids' => collect($candidates)->pluck('id')->all(),
                ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)),
                'candidates' => $candidates,
            ];
        })
            ->filter(fn (array $group) => in_array($group['key'], self::ANNOUNCED_GROUPS, true))
            // Legacy key variants can normalize onto one key; the first group
            // (poll group order) wins so one state row exists per key.
            ->unique('key')
            ->values()
            ->all();

        return ['groups' => $groups];
    }

    private function scores(Poll $poll, Collection $candidates): Collection
    {
        if ($candidates->isEmpty()) {
            return collect();
        }

        // Split candidates so the common case is a single indexed
        // whereIn(poll_id, candidate_id) aggregation with no per-row
        // predicates. Only archived candidates with a term cutoff need an
        // extra day bound, and those are the only orWhere branches issued
        // (usually a handful, not one per candidate).
        $plainIds = [];
        $cutoffs = [];
        foreach ($candidates as $id => $candidate) {
            if (($candidate->status ?? null) === 'archived' && $candidate->term_ended_at) {
                $cutoffs[$id] = $candidate->term_ended_at;
            } else {
                $plainIds[] = $id;
            }
        }

        $base = fn () => DB::table('daily_scores')
            ->select('candidate_id', DB::raw('SUM(votes) as votes'), DB::raw('SUM(score) as score'))
            ->where('poll_id', $poll->id);

        $rows = collect();
        if ($plainIds !== []) {
            $rows = $rows->concat(
                $base()->whereIn('candidate_id', $plainIds)->groupBy('candidate_id')->get()
            );
        }
        if ($cutoffs !== []) {
            $rows = $rows->concat(
                $base()->where(function ($query) use ($cutoffs) {
                    foreach ($cutoffs as $id => $termEnd) {
                        $query->orWhere(function ($candidateQuery) use ($id, $termEnd) {
                            $candidateQuery->where('candidate_id', $id)
                                ->where('day', '<=', $termEnd instanceof \DateTimeInterface ? $termEnd->format('Y-m-d') : $termEnd);
                        });
                    }
                })->groupBy('candidate_id')->get()
            );
        }

        return $rows
            ->map(function ($row) use ($candidates) {
                $candidate = $candidates->get($row->candidate_id);

                return [
                    'candidateId' => $row->candidate_id,
                    'name' => $candidate?->name ?? '',
                    'title' => $candidate?->title,
                    'xHandle' => $candidate?->resolvedXHandle(),
                    'imageUrl' => $candidate?->resolvedImageUrl(),
                    'originalUrl' => $candidate?->resolvedImageUrl(),
                    'category' => $candidate?->category,
                    'groupId' => $candidate?->candidate_group_id,
                    'status' => $candidate?->status ?? 'active',
                    'termStartedAt' => $candidate?->term_started_at?->toDateString(),
                    'termEndedAt' => $candidate?->term_ended_at?->toDateString(),
                    'archiveReason' => $candidate?->archive_reason,
                    'successorId' => $candidate?->successor_id,
                    'votes' => (int) $row->votes,
                    'score' => (int) $row->score,
                    'avg' => $row->votes > 0 ? round($row->score / $row->votes, 2) : 0.0,
                ];
            })
            ->sort(function (array $left, array $right) use ($candidates) {
                $comparison = $right['avg'] <=> $left['avg'];
                if ($comparison !== 0) {
                    return $comparison;
                }

                $comparison = $right['votes'] <=> $left['votes'];
                if ($comparison !== 0) {
                    return $comparison;
                }

                $comparison = ($candidates[$left['candidateId']]->sort ?? 0)
                    <=> ($candidates[$right['candidateId']]->sort ?? 0);

                return $comparison !== 0
                    ? $comparison
                    : strcmp($left['candidateId'], $right['candidateId']);
            })
            ->values();
    }

    /**
     * Each ranked candidate's daily series, date-ordered; weekly once it is
     * longer than 180 points. Moved here from PollController with the payload.
     *
     * @param  Collection<string, Candidate>  $candidates
     * @return array<string, list<array{date: string, votes: int, score: int}>>
     */
    private function history(Poll $poll, Collection $candidates): array
    {
        $query = DB::table('daily_scores')
            ->where('poll_id', $poll->id)
            ->select('candidate_id', 'day', 'votes', 'score')
            // Primary-key order (poll_id, candidate_id, day): rows come back
            // already grouped per candidate and date-sorted, with no filesort.
            ->orderBy('candidate_id')
            ->orderBy('day');

        if ($candidates !== null) {
            if ($candidates->isEmpty()) {
                return [];
            }
            $query->whereIn('candidate_id', $candidates->keys());
        }

        // One pass. The rows arrive grouped per candidate and date-ordered (see
        // the ORDER BY above), so there is nothing to group or sort again; doing
        // that through collections cost more than the query for a year of
        // daily scores.
        $cutoffs = [];
        $history = [];

        foreach ($query->get() as $row) {
            $id = $row->candidate_id;

            if ($candidates !== null) {
                if (! array_key_exists($id, $cutoffs)) {
                    $c = $candidates->get($id);
                    // false: not one of ours. null: no cutoff. string: last day of the term.
                    $cutoffs[$id] = $c === null
                        ? false
                        : (($c->status === 'archived' && $c->term_ended_at) ? $c->term_ended_at->toDateString() : null);
                }
                if ($cutoffs[$id] === false || ($cutoffs[$id] !== null && ! ($row->day <= $cutoffs[$id]))) {
                    continue;
                }
            }

            $history[$id][] = [
                'date' => $row->day,
                'votes' => (int) $row->votes,
                'score' => (int) $row->score,
            ];
        }

        foreach ($history as $id => $series) {
            // Downsample long histories to weekly buckets (last point per
            // ISO week wins; the series is date-ordered). Charts cannot
            // render thousands of daily points, and the payload stays
            // bounded as the poll ages.
            if (count($series) > 180) {
                $bucketed = [];
                foreach ($series as $point) {
                    $bucketed[date('o-W', strtotime($point['date']))] = $point;
                }
                $history[$id] = array_values($bucketed);
            }
        }

        return $history;
    }

    public function normalizeGroupKey(string $key): string
    {
        return match ($key) {
            'minister' => 'ministers',
            'governor' => 'governors',
            'secur', 'security' => 'security',
            default => $key,
        };
    }
}
