<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\DailyScore;
use App\Models\Poll;
use App\Services\Polls\PollEditor;
use App\Services\Polls\PollRules;
use App\Services\TierlistLeaderboard;
use App\Services\VotingService;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use App\Support\Seo\SeoMeta;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Inertia\Inertia;

class PollController extends Controller
{
    public function __construct(
        private readonly TierlistLeaderboard $tierlistLeaderboard,
        private readonly PollEditor $editor,
    ) {}

    public function renderIndex(Request $request)
    {
        // Mirror the JSON index(): inactive polls are only visible to admins,
        // never rendered to guests.
        $polls = $this->canViewInactive($request) ? Poll::all() : Poll::where('is_active', true)->get();

        return Inertia::render('Polls/Index', [
            'polls' => $polls,
        ]);
    }

    /**
     * Whether the caller may see polls that are not currently running.
     *
     * Used by renderIndex() to decide between Poll::all() and the active-only
     * set. Seeing a deactivated poll is a moderation view, so it is gated on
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
        $poll = Poll::idOrSlug($slug)->firstOrFail();
        SeoMeta::remember($request, 'poll', $poll);
        $today = Carbon::now($poll->safeTimezone())->startOfDay();

        $groups = $poll->groups()->get();

        $candidates = $this->publicCandidates($poll, $request->boolean('include_archived'), $groups)
            ->get()->map(fn ($c) => [
                'id' => $c->id,
                'name' => $c->name,
                'title' => $c->title,
                'imageUrl' => $c->image_url ?: null,
                'originalUrl' => $c->image_url ?: null,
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
        $validated = $request->validate(['status' => app(PollRules::class)->statusFilter()]);
        $poll = Poll::idOrSlug($slug)->firstOrFail();
        SeoMeta::remember($request, 'poll', $poll);
        $status = PollRules::normalizeStatus($validated['status'] ?? 'active');

        return Inertia::render('Polls/Leaderboard', $this->leaderboardPayload($poll, $status));
    }

    public function renderTierList(Request $request)
    {
        $poll = Poll::where('slug', Poll::coreSlug())->firstOrFail();
        $today = Carbon::now($poll->safeTimezone())->startOfDay();

        $groups = $poll->groups()->get();

        $candidates = $this->publicCandidates($poll, false, $groups)
            ->get()->map(fn ($c) => [
                'id' => $c->id,
                'name' => $c->name,
                'title' => $c->title,
                'imageUrl' => $c->image_url ?: null,
                'originalUrl' => $c->image_url ?: null,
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
        $query = $poll->candidates()->orderBy('sort');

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
        $validated = $request->validate(['status' => app(PollRules::class)->statusFilter()]);
        $poll = Poll::where('slug', Poll::coreSlug())->firstOrFail();
        $status = PollRules::normalizeStatus($validated['status'] ?? 'active');

        return Inertia::render('TierList/Leaderboard', $this->leaderboardPayload($poll, $status));
    }

    public function index(Request $request)
    {
        // Same gate as renderIndex(): the capability decides the same way
        // wherever the list is served.
        return Envelope::make($this->canViewInactive($request) ? Poll::all() : Poll::where('is_active', true)->get());
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'title' => 'required|string|max:200',
            'slug' => 'required|string|max:100|alpha_dash|unique:polls,slug',
            'timezone' => 'nullable|string|max:64|timezone',
            'is_active' => 'boolean',
        ]);

        return Envelope::make($this->editor->createPoll(Actor::fromRequest($request), $data), 201);
    }

    public function update(Request $request, $id)
    {
        $poll = Poll::findOrFail($id);
        $validated = $request->validate([
            'title' => 'sometimes|string|max:200',
            'slug' => 'sometimes|string|max:100|alpha_dash|unique:polls,slug,'.$id,
            'timezone' => 'nullable|string|max:64|timezone',
            'is_active' => 'boolean',
        ]);

        // Renaming the core poll away is refused inside (it backs /tierlist).
        return Envelope::make($this->editor->updatePoll(Actor::fromRequest($request), $poll, $validated));
    }

    public function destroy(Request $request, $id)
    {
        // Deleting the core poll is refused inside (it backs /tierlist).
        $this->editor->deletePoll(Actor::fromRequest($request), Poll::findOrFail($id));

        return Envelope::make(null);
    }

    public function show(Request $request, $idOrSlug)
    {
        $poll = Poll::idOrSlug($idOrSlug)->firstOrFail();
        $today = Carbon::now($poll->safeTimezone())->startOfDay();

        // The dashboard editor reads this endpoint and must still see disabled
        // categories (it is how they get re-enabled), so a polls editor gets the
        // full roster. Everyone else gets what the public pages show: published
        // categories only, and no candidate from a disabled one.
        $isEditor = $request->user()?->hasPermission(PermissionCatalogue::POLLS_EDIT) ?? false;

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
                'today_scores' => DailyScore::where('poll_id', $poll->id)->where('day', $today)->get(),
                'vote_day' => $today->toIso8601String(),
            ],
        );
    }

    public function leaderboard(Request $request, $slug)
    {
        // Resolve by UUID or slug (matches show()); canonical vocabulary is
        // active | former | all, with 'archived' accepted as an alias of
        // 'former'. Anything else is a 422, not a silent fallback to 'active'.
        $validated = $request->validate(['status' => app(PollRules::class)->statusFilter()]);
        $poll = Poll::idOrSlug($slug)->firstOrFail();
        $status = PollRules::normalizeStatus($validated['status'] ?? 'active');
        $results = $this->leaderboardPayload($poll, $status);

        $response = Envelope::make($results);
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

    public function submit(Request $request, VotingService $votingService, ?string $idOrSlug = null)
    {
        if ($idOrSlug !== null && ! $request->filled('pollSlug')) {
            $request->merge(['pollSlug' => $idOrSlug]);
        }

        $data = $request->validate([
            'pollSlug' => 'required|string',
            'tiers' => 'required|array',
            'deviceId' => 'required|string|min:8',
        ]);

        $poll = Poll::idOrSlug($data['pollSlug'])->firstOrFail();
        $votingService->submit(
            $poll,
            $data['tiers'],
            hash('sha256', $data['deviceId']),
            hash('sha256', $request->ip() ?: 'unknown'),
            $request->header('User-Agent')
        );

        return Envelope::make(null);
    }
}
