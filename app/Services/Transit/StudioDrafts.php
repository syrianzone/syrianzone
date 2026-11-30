<?php

namespace App\Services\Transit;

use App\Exceptions\Transit\TransitActionException;
use App\Models\Route;
use App\Models\RouteDraft;
use App\Models\TransitRouteLog;
use App\Models\User;
use App\Support\Auth\Actor;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;

/**
 * Transit Studio drafts as their contributors see them: listing, creating,
 * withdrawing, and the live route an editor's edit takes off the map while it
 * waits for review. Reviewing drafts is TransitAdminService.
 */
class StudioDrafts
{
    /** Most drafts one contributor's own listing returns, newest first. */
    private const OWN_LIST_LIMIT = 200;

    public function __construct(
        private readonly TransitCache $cache,
        private readonly TransitAdminService $admin,
    ) {}

    /**
     * A user's own drafts, newest first, optionally in one status.
     *
     * @return Collection<int, RouteDraft>
     */
    public function ownedBy(int $userId, ?string $status): Collection
    {
        return RouteDraft::where('user_id', $userId)
            ->with(['city:id,name_ar,name_en', 'linkedRoute:id,name_ar,name_en'])
            ->orderBy('created_at', 'desc')
            ->when($status !== null, fn ($q) => $q->where('status', $status))
            ->limit(self::OWN_LIST_LIMIT)
            ->get();
    }

    /**
     * Refuses a change to a draft that its contributor may no longer make: a
     * banned account changes nothing, and an approved draft is the record of
     * the route it became, so only a transit editor may reopen it.
     *
     * @throws TransitActionException<403> contributorBanned
     * @throws TransitActionException<422> draftClosed
     */
    public function ensureOpenTo(User $user, RouteDraft $draft, bool $asEditor): void
    {
        if ($user->is_banned) {
            throw TransitActionException::contributorBanned();
        }

        if (! $asEditor && $draft->status === 'approved') {
            throw TransitActionException::draftClosed((int) $draft->id);
        }
    }

    /**
     * Saves a contributor's edit as a resubmission for review: the draft goes
     * back to the pending queue (even when an admin edits someone else's draft
     * or an anonymous submission), and when an editor of its governorate edits
     * a draft linked to a published route, that route goes offline until review.
     *
     * Decided on the row as it is now, under the lock approval takes
     * (TransitAdminService::approveDraft): a save that started before an
     * approval committed must not reopen the draft.
     *
     * @param  array<string, mixed>  $changes
     *
     * @throws TransitActionException<403> contributorBanned
     * @throws TransitActionException<422> draftClosed
     */
    public function resubmit(User $user, RouteDraft $draft, array $changes, bool $asEditor): RouteDraft
    {
        return DB::transaction(function () use ($user, $draft, $changes, $asEditor): RouteDraft {
            $draft = RouteDraft::whereKey($draft->id)->lockForUpdate()->firstOrFail();
            $this->ensureOpenTo($user, $draft, $asEditor);

            if ($draft->status !== 'pending' || $draft->route_id) {
                $changes['status'] = 'pending';
                $changes['rejection_reason'] = null;
            }

            if ($draft->route_id && $asEditor) {
                $this->withdrawLiveRoute($draft->route_id, $draft->id, $user->id);
            }

            $draft->update($changes);

            return $draft;
        });
    }

    /**
     * Refuses to move an edit of a live route to another governorate: on
     * approval it would rewrite a route outside the city it was reviewed in.
     *
     * @throws TransitActionException<422> linkedDraftCity
     */
    public function ensureCityKept(RouteDraft $draft, string $cityId): void
    {
        if ($draft->route_id !== null && $cityId !== $draft->city_id) {
            throw TransitActionException::linkedDraftCity((int) $draft->id);
        }
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findOrFail(int|string $id): RouteDraft
    {
        return RouteDraft::findOrFail($id);
    }

    /**
     * A draft with its author's name, its city and its linked route.
     *
     * @throws ModelNotFoundException
     */
    public function findForDetailOrFail(int|string $id): RouteDraft
    {
        return RouteDraft::with(['user:id,name', 'city:id,name_ar,name_en', 'linkedRoute:id,name_ar,name_en'])->findOrFail($id);
    }

    /**
     * A published or hidden route with its city, to open in the editor.
     *
     * @throws ModelNotFoundException
     */
    public function findRouteOrFail(int|string $routeId): Route
    {
        return Route::with(['city:id,name_ar,name_en'])->findOrFail($routeId);
    }

    public function findRoute(int|string $routeId): ?Route
    {
        return Route::find($routeId);
    }

    /**
     * A new pending draft.
     *
     * @param  array<string, mixed>  $attributes
     */
    public function create(array $attributes): RouteDraft
    {
        return RouteDraft::create([...$attributes, 'status' => 'pending']);
    }

    /**
     * Withdraws a pending draft. Withdrawing an edit ends its review, exactly
     * as rejecting it does, so a route it took offline goes back on the map.
     * The caller has already checked the actor may edit this draft, so the
     * restore runs as a trusted call on their behalf.
     */
    public function withdraw(Actor $actor, RouteDraft $draft): void
    {
        DB::transaction(function () use ($draft, $actor) {
            if ($draft->route_id) {
                $this->admin->restoreLinkedRoute($actor, $draft);
            }

            $draft->delete();
        });
    }

    /**
     * Takes a published route off the map while an edit to it waits for
     * review, so the public map never shows the geometry being replaced. The
     * route goes to `disapproved` (the off-map status used elsewhere), only
     * this draft's review may put it back (see Route::booted), and a log entry
     * records why.
     */
    public function withdrawLiveRoute(int|string|null $routeId, int $draftId, ?int $userId): void
    {
        if (! $routeId) {
            return;
        }

        $route = Route::find($routeId);
        if (! $route || $route->status !== 'published') {
            return;
        }

        $route->status = 'disapproved';
        $route->withdrawn_for_draft_id = $draftId;
        $route->save();

        TransitRouteLog::create([
            'route_id' => $route->id,
            'action' => 'unpublished_for_edit',
            'description' => "سحب الخط '{$route->name_ar}' مؤقتاً من الخريطة بانتظار مراجعة التعديلات (مساهمة #{$draftId})",
            'user_id' => $userId ?? auth()->id(),
        ]);

        $this->cache->forgetCity($route->city_id);
    }
}
