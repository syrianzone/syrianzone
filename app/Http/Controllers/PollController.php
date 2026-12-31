<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\Candidate;
use App\Models\Poll;
use App\Services\Polls\PollDirectory;
use App\Services\Polls\PollEditor;
use App\Services\Polls\PollRules;
use App\Services\TierlistLeaderboard;
use App\Services\VotingService;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use App\Support\Seo\SeoMeta;
use Carbon\Carbon;
use Dedoc\Scramble\Attributes\BodyParameter;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Inertia\Inertia;

class PollController extends Controller
{
    public function __construct(
        private readonly TierlistLeaderboard $tierlistLeaderboard,
        private readonly PollEditor $editor,
        private readonly PollDirectory $polls,
        private readonly PollRules $rules,
    ) {}

    public function renderIndex(Request $request)
    {
        // Mirror the JSON index(): inactive polls are only visible to admins,
        // never rendered to guests.
        $polls = $this->polls->list($this->canViewInactive($request));

        return Inertia::render('Polls/Index', [
            'polls' => $polls,
        ]);
    }

    /**
     * Whether the caller may see polls that are not currently running.
     *
     * Used by renderIndex() to decide between every poll and the active-only
     * set, and by every read of one poll: a poll that is not running is not
     * found for anyone else. Seeing a deactivated poll is a moderation view, so it is gated on
     * polls.edit rather than on a role — which meant a capability-only staff
     * account was shown a polls tab and then an active-only list.
     *
     * This governs the *poll* list, in both renderIndex() and index(). It says
     * nothing about *candidates*: show() filters archived candidates on its own
     * `include_archived` flag, and deliberately does not consult this. Archived
     * candidates are already public — the guest-accessible
     * /api/polls/{slug}/leaderboard?status=former returns exactly the same rows —
     * so that flag is a rendering convenience, not a moderation boundary, and
     * gating it here would hide nothing.
     */
    private function canViewInactive(Request $request): bool
    {
        $user = $request->user();

        return $user !== null && $user->hasPermission(PermissionCatalogue::POLLS_EDIT);
    }

    public function renderShow(Request $request, $slug)
    {
        $poll = $this->polls->findReadableOrFail($slug, $this->canViewInactive($request));
        SeoMeta::remember($request, 'poll', $poll);
        $today = Carbon::now($poll->safeTimezone())->startOfDay();

        $groups = $poll->groups()->get();

        $candidates = $this->publicCandidates($poll, $request->boolean('include_archived'), $groups)
            ->get()->map(fn ($c) => [
                'id' => $c->id,
                'name' => $c->name,
                'title' => $c->title,
                'imageUrl' => $c->resolvedImageUrl(),
                'originalUrl' => $c->resolvedImageUrl(),
                'category' => $c->category,
                'candidate_group_id' => $c->candidate_group_id,
            ]);

        return Inertia::render('Polls/Show', [
            'poll' => $poll,
            'candidates' => $candidates,
            'groups' => $groups->where('is_active', true)->values(),
            'voteDay' => $today->toIso8601String(),
        ]);
    }

    public function renderLeaderboard(Request $request, $slug)
    {
        $validated = $request->validate($this->rules->statusFilters());
        $poll = $this->polls->findReadableOrFail($slug, $this->canViewInactive($request));
        SeoMeta::remember($request, 'poll', $poll);
        $status = PollRules::normalizeStatus($validated['status'] ?? 'active');

        return Inertia::render('Polls/Leaderboard', $this->leaderboardPayload($poll, $status));
    }

    /** The core poll's pages, like every poll's, are not found while it is not running. */
    private function ensureReadable(Request $request, Poll $poll): void
    {
        if (! $poll->is_active && ! $this->canViewInactive($request)) {
            abort(404);
        }
    }

    public function renderTierList(Request $request)
    {
        $poll = $this->polls->coreOrFail();
        $this->ensureReadable($request, $poll);
        $today = Carbon::now($poll->safeTimezone())->startOfDay();

        $groups = $poll->groups()->get();

        $candidates = $this->publicCandidates($poll, false, $groups)
            ->get()->map(fn ($c) => [
                'id' => $c->id,
                'name' => $c->name,
                'title' => $c->title,
                'imageUrl' => $c->resolvedImageUrl(),
                'originalUrl' => $c->resolvedImageUrl(),
                'category' => $c->category,
                'candidate_group_id' => $c->candidate_group_id,
            ]);

        return Inertia::render('TierList/Index', [
            'poll' => $poll,
            'candidates' => $candidates,
            'groups' => $groups->where('is_active', true)->values(),
            'voteDay' => $today->toIso8601String(),
        ]);
    }

    /**
     * The candidates a guest may see and rank: archived ones are included on
     * request, but anyone in a disabled category never is — a disabled
     * category is not published, so neither is its roster.
     */
    private function publicCandidates(Poll $poll, bool $includeArchived = false, ?Collection $groups = null)
    {
        $query = $poll->candidates()->with(Candidate::GOVT_OFFICIAL_MEDIA_RELATIONS)->orderBy('sort');

        if (! $includeArchived) {
            $query->where('status', 'active');
        }

        // Callers that also render the category list pass the groups they
        // already loaded, so the roster costs one groups query, not two.
        $disabledGroupIds = $groups !== null
            ? $groups->where('is_active', false)->pluck('id')
            : $poll->groups()->disabled()->pluck('id');

        return $query->outsideDisabledGroups($disabledGroupIds);
    }

    public function renderTierListLeaderboard(Request $request)
    {
        $validated = $request->validate($this->rules->statusFilters());
        $poll = $this->polls->coreOrFail();
        $this->ensureReadable($request, $poll);
        $status = PollRules::normalizeStatus($validated['status'] ?? 'active');

        return Inertia::render('TierList/Leaderboard', $this->leaderboardPayload($poll, $status));
    }

    public function store(Request $request)
    {
        $data = $request->validate($this->rules->poll());

        return Envelope::make($this->editor->createPoll(Actor::fromRequest($request), $data), 201);
    }

    public function update(Request $request, string $id)
    {
        $poll = $this->polls->findOrFail($id);
        $validated = $request->validate($this->rules->pollUpdate($id));

        // Renaming the core poll away is refused inside (it backs /tierlist).
        return Envelope::make($this->editor->updatePoll(Actor::fromRequest($request), $poll, $validated));
    }

    public function destroy(Request $request, $id)
    {
        // Deleting the core poll is refused inside (it backs /tierlist).
        $this->editor->deletePoll(Actor::fromRequest($request), $this->polls->findOrFail($id));

        return Envelope::make(null);
    }

    public function show(Request $request, $idOrSlug)
    {
        // The dashboard editor reads this endpoint and must still see disabled
        // categories (it is how they get re-enabled), so a polls editor gets the
        // full roster. Everyone else gets what the public pages show: published
        // categories only, and no candidate from a disabled one.
        $isEditor = $this->canViewInactive($request);

        $poll = $this->polls->findReadableOrFail($idOrSlug, $isEditor);
        $today = Carbon::now($poll->safeTimezone())->startOfDay();

        $groups = $poll->groups()->get();

        $candidatesQuery = $isEditor
            ? $poll->candidates()->orderBy('sort')
            : $this->publicCandidates($poll, $request->boolean('include_archived'), $groups);

        if ($isEditor && ! $request->boolean('include_archived')) {
            $candidatesQuery->where('status', 'active');
        }

        // The poll is `data`; its categories and candidates are `included`, and
        // today's scores and the vote day the board counts toward are `meta`.
        return Envelope::make(
            $poll,
            included: [
                'groups' => $isEditor ? $groups : $groups->where('is_active', true)->values(),
                'candidates' => $candidatesQuery->get(),
            ],
            meta: [
                'today_scores' => $this->polls->scoresOn($poll, $today),
                'vote_day' => $today->toIso8601String(),
            ],
        );
    }

    public function leaderboard(Request $request, $slug)
    {
        // Resolve by UUID or slug (matches show()); canonical vocabulary is
        // active | former | all, with 'archived' accepted as an alias of
        // 'former'. Anything else is a 422, not a silent fallback to 'active'.
        $validated = $request->validate($this->rules->statusFilters());
        $poll = $this->polls->findReadableOrFail($slug, $this->canViewInactive($request));
        $status = PollRules::normalizeStatus($validated['status'] ?? 'active');
        $results = $this->leaderboardPayload($poll, $status);

        $response = Envelope::make($results);

        // Only an editor reads a poll that is not running: a shared cache must
        // not hand their copy to the next guest.
        if (! $poll->is_active) {
            return $response->setPrivate();
        }

        // generated_at is part of the cached payload, so the ETag is stable
        // for the cache TTL and a second viewer within 60s gets a 304.
        $response->setEtag(sha1($response->getContent() ?: ''));
        $response->setPublic();
        $response->setMaxAge(60);
        $response->setSharedMaxAge(60);
        if ($response->isNotModified($request)) {
            return $response;
        }

        return $response;
    }

    /**
     * The leaderboard both pages and the API serve (see
     * TierlistLeaderboard::publicPayload(), which caches it).
     */
    private function leaderboardPayload(Poll $poll, string $status): array
    {
        return $this->tierlistLeaderboard->publicPayload($poll, $status);
    }

    #[BodyParameter('tiers', description: 'Candidates per tier (S best … F worst), each tier ranked by `pos`.')]
    public function submit(Request $request, VotingService $votingService, string $idOrSlug)
    {
        $data = $request->validate($this->rules->ballot());

        $poll = $this->polls->findOrFailByIdOrSlug($idOrSlug);
        $user = $request->user();

        // One ballot a day per account when signed in; otherwise per device.
        // The account key is keyed with the app secret: a guest picks its
        // deviceId freely, so a plain hash of `user:<id>` could be forged to
        // take an account's ballot for the day.
        $votingService->submit(
            $poll,
            $data['tiers'],
            $user !== null
                ? hash_hmac('sha256', 'poll-voter:user:'.$user->id, (string) config('app.key'))
                : hash('sha256', $data['deviceId']),
            hash('sha256', $request->ip() ?: 'unknown'),
            $request->header('User-Agent'),
            signedIn: $user !== null,
        );

        return Envelope::make(null);
    }
}
