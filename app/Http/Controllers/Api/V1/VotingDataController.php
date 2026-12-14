<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\Candidate;
use App\Models\Poll;
use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollRules;
use App\Support\Permissions\PermissionCatalogue;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Public read-only voting data API (issue #53).
 *
 * Exposes raw voting data for power users, in the API's envelope (lists as
 * `data`, pages with `meta.pagination`). Voter-identifying columns
 * (voter_key, ip_hash, user_agent) and user-specific columns (polls.user_id)
 * are never selected here; keep it that way when extending this controller.
 */
class VotingDataController extends Controller
{
    /**
     * A page is bounded twice: by rows, and by the date window below. 200
     * ballots with their items is already a large body on a slow connection.
     */
    private const MAX_PER_PAGE = 200;

    private const DEFAULT_PER_PAGE = 100;

    private const POLL_COLUMNS = ['id', 'slug', 'title', 'timezone', 'is_active', 'created_at', 'updated_at'];

    private const CANDIDATE_COLUMNS = [
        'id', 'poll_id', 'candidate_group_id', 'name', 'title', 'x_handle', 'image_url', 'category', 'sort',
        'status', 'term_started_at', 'term_ended_at', 'archive_reason', 'successor_id',
    ];

    private const BALLOT_COLUMNS = ['id', 'poll_id', 'vote_day', 'created_at'];

    /**
     * Maximum inclusive date span for scores/ballots scans. The (poll_id,
     * vote_day) index bounds each page, but an unbounded range is still a
     * full-table walk (and a count of it, for the pagination) — reject it with
     * a 422 instead of serving it slowly. A missing end of the range is filled
     * in from the other one, and no range at all means the latest window.
     */
    private const MAX_DATE_SPAN_DAYS = 31;

    public function __construct(
        private readonly PollDirectory $polls,
        private readonly PollRules $rules,
    ) {}

    /**
     * @response array{data: list<array{id: string, slug: string, title: string, timezone: string|null, is_active: bool, created_at: string|null, updated_at: string|null}>}
     */
    public function index()
    {
        return Envelope::make(
            $this->polls->active(self::POLL_COLUMNS)
        );
    }

    /**
     * @response array{data: list<array{id: string, poll_id: string, candidate_group_id: string|null, name: string, title: string|null, x_handle: string|null, image_url: string|null, category: string|null, sort: int, status: string, term_started_at: string|null, term_ended_at: string|null, archive_reason: string|null, successor_id: string|null}>}
     */
    public function candidates(Request $request, $idOrSlug)
    {
        $poll = $this->findPoll($request, $idOrSlug);

        // Same vocabulary as the legacy leaderboard (see PollRules::STATUSES):
        // active | former | all, with 'archived' accepted as an alias of
        // 'former'. Invalid values are a 422, not a silent default.
        $validated = $request->validate($this->rules->statusFilters());
        $status = PollRules::normalizeStatus($validated['status'] ?? 'all');

        $query = $poll->candidates()->with(Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS)->orderBy('sort');
        if ($status !== 'all') {
            // 'former' is the public name for the 'archived' DB value.
            $query->where('status', $status === 'former' ? 'archived' : $status);
        }

        // A disabled category is not published, so neither is its roster.
        if (! $this->isEditor($request)) {
            $query->outsideDisabledGroups($this->polls->disabledGroupIds($poll));
        }

        $candidates = $query->get([...self::CANDIDATE_COLUMNS, 'govt_official_id'])->map(static fn ($candidate): array => [
            'id' => $candidate->id,
            'poll_id' => $candidate->poll_id,
            'candidate_group_id' => $candidate->candidate_group_id,
            'name' => $candidate->name,
            'title' => $candidate->title,
            'x_handle' => $candidate->resolvedXHandle(),
            'image_url' => $candidate->resolvedImageUrl(),
            'category' => $candidate->category,
            'sort' => (int) $candidate->sort,
            'status' => $candidate->status,
            'term_started_at' => $candidate->term_started_at,
            'term_ended_at' => $candidate->term_ended_at,
            'archive_reason' => $candidate->archive_reason,
            'successor_id' => $candidate->successor_id,
        ]);

        return Envelope::make($candidates);
    }

    /**
     * @response array{data: list<array{candidate_id: string, day: string, votes: int, score: int}>, meta: array{pagination: array{current_page: int, last_page: int, per_page: int, total: int}}}
     */
    public function scores(Request $request, $idOrSlug)
    {
        $poll = $this->findPoll($request, $idOrSlug);
        $filters = $request->validate($this->rules->scoreFilters());
        [$from, $to] = $this->window($filters['from'] ?? null, $filters['to'] ?? null, $poll);

        $query = $poll->dailyScores()
            ->select(['candidate_id', 'day', 'votes', 'score'])
            ->orderBy('day')
            ->orderBy('candidate_id')
            ->where('day', '>=', $from->toDateString())
            ->where('day', '<', $to->copy()->addDay()->toDateString());

        if (! empty($filters['candidate_id'])) {
            $query->where('candidate_id', $filters['candidate_id']);
        }

        // The scores of a disabled category's candidates are not published
        // either (the leaderboard leaves them out the same way).
        if (! $this->isEditor($request)) {
            $hidden = $this->polls->unpublishedCandidateIds($poll);
            if ($hidden->isNotEmpty()) {
                $query->whereNotIn('candidate_id', $hidden);
            }
        }

        return Envelope::paginated($query->paginate($this->perPage($request)));
    }

    /**
     * @response array{data: list<array{id: string, poll_id: string, vote_day: string, created_at: string|null, items: list<array{id: string, ballot_id: string, candidate_id: string, tier: string, position: int}>}>, meta: array{pagination: array{current_page: int, last_page: int, per_page: int, total: int}}}
     */
    public function ballots(Request $request, $idOrSlug)
    {
        $poll = $this->findPoll($request, $idOrSlug);
        $filters = $request->validate($this->rules->ballotFilters());
        [$from, $to] = $this->window($filters['from'] ?? null, $filters['to'] ?? null, $poll);

        $query = $poll->ballots()
            ->select(self::BALLOT_COLUMNS)
            ->with('items:id,ballot_id,candidate_id,tier,position')
            ->orderBy('vote_day')
            ->orderBy('id')
            ->where('vote_day', '>=', $from->toDateString())
            ->where('vote_day', '<', $to->copy()->addDay()->toDateString());

        return Envelope::paginated($query->paginate($this->perPage($request)));
    }

    /** A poll that is not running is not found, except by a polls editor. */
    private function findPoll(Request $request, $idOrSlug): Poll
    {
        return $this->polls->findReadableOrFail((string) $idOrSlug, $this->isEditor($request), self::POLL_COLUMNS);
    }

    private function isEditor(Request $request): bool
    {
        return $request->user()?->hasPermission(PermissionCatalogue::POLLS_EDIT) ?? false;
    }

    /**
     * The inclusive days a scan covers, never more than MAX_DATE_SPAN_DAYS
     * apart: both ends as asked, or the missing one derived from the other,
     * or the window ending today (in the poll's timezone) when neither is
     * given.
     *
     * @return array{0: Carbon, 1: Carbon}
     */
    private function window(?string $from, ?string $to, Poll $poll): array
    {
        $start = $from !== null ? Carbon::parse($from)->startOfDay() : null;
        $end = $to !== null ? Carbon::parse($to)->startOfDay() : null;

        if ($start !== null && $end !== null) {
            if ($start->diffInDays($end, true) > self::MAX_DATE_SPAN_DAYS - 1) {
                throw ValidationException::withMessages([
                    'to' => 'Date range must not exceed '.self::MAX_DATE_SPAN_DAYS.' days (inclusive).',
                ]);
            }

            return [$start, $end];
        }

        if ($start !== null) {
            return [$start, $start->copy()->addDays(self::MAX_DATE_SPAN_DAYS - 1)];
        }

        $end ??= Carbon::now($poll->safeTimezone())->startOfDay();

        return [$end->copy()->subDays(self::MAX_DATE_SPAN_DAYS - 1), $end];
    }

    private function perPage(Request $request): int
    {
        $perPage = (int) $request->query('per_page', (string) self::DEFAULT_PER_PAGE);

        return max(1, min($perPage, self::MAX_PER_PAGE));
    }
}
