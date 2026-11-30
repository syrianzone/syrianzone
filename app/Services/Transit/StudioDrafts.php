<?php

namespace App\Services\Transit;

use App\Models\Route;
use App\Models\RouteDraft;
use App\Models\TransitRouteLog;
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
            ->get();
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
