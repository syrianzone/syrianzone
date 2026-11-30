<?php

namespace App\Services\Places;

use App\Models\Place;
use App\Models\PlaceEditSuggestion;
use App\Models\PlacePhoto;
use App\Models\PlaceReport;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

/**
 * The single shape places are presented in.
 *
 * The web dashboard, the agent tools and the public mishwar endpoints all read
 * the same rows. The admin and agent surfaces share one shape, and the public
 * surfaces have their own — narrower — shapes, also built here, so a field can
 * be renamed once instead of in every controller that served it.
 */
class PlacePresenter
{
    /**
     * Base query for the moderation queue, with the relations the serializer
     * needs already eager-loaded.
     */
    public function query(?int $viewerId = null): Builder
    {
        return Place::with(['user', 'photos'])
            ->withExists(['saves as saved_by_me' => fn ($q) => $q->where('user_id', $viewerId)])
            ->latest();
    }

    /**
     * @return LengthAwarePaginator<int, Place>
     */
    public function paginate(?string $status, int $perPage = 20, ?int $viewerId = null, ?int $page = null): LengthAwarePaginator
    {
        $query = $this->query($viewerId);

        if ($status !== null && $status !== 'all') {
            $query->where('status', $status);
        }

        // A null page is read off the HTTP request; an agent passes its own.
        return $query->paginate($perPage, ['*'], 'page', $page);
    }

    public function present(Place $place, ?int $viewerId = null): Place
    {
        return $this->query($viewerId)->findOrFail($place->id);
    }

    /**
     * The moderation row: everything a reviewer or an agent needs.
     *
     * @return array<string, mixed>
     */
    public function item(Place $p): array
    {
        return [
            'id' => $p->id,
            'name' => $p->name,
            'category' => $p->category,
            'description' => $p->description,
            'lat' => $p->lat,
            'lng' => $p->lng,
            'thumb_url' => $p->photos->first()?->thumb_url,
            'saves_count' => $p->saves_count,
            'status' => $p->status,
            'user' => [
                'id' => $p->user->id,
                'name' => $p->user->name,
                'avatar_url' => $p->user->avatar_url,
            ],
            'photos' => $p->photos->map(fn ($photo) => $this->photo($photo))->values(),
            'saved_by_me' => (bool) $p->saved_by_me,
            'created_at' => $p->created_at,
            'rejection_reason' => $p->rejection_reason,
            'merged_into_id' => $p->merged_into_id,
        ];
    }

    /**
     * The public list row: the map, the cards and the nearby drawer.
     *
     * @return array<string, mixed>
     */
    public function publicListItem(Place $p): array
    {
        return [
            'id' => $p->id,
            'name' => $p->name,
            'category' => $p->category,
            'description' => $p->description,
            'lat' => $p->lat,
            'lng' => $p->lng,
            'thumb_url' => $p->photos->first()?->thumb_url,
            'saves_count' => $p->saves_count,
            'url' => $p->publicPath(),
        ];
    }

    /**
     * The public detail: the list row plus moderation state, the contributor's
     * standing and every photo.
     *
     * @param  array{points: int, level: int}  $guide
     * @return array<string, mixed>
     */
    public function publicDetail(Place $p, array $guide, bool $savedByMe): array
    {
        return [
            ...$this->publicListItem($p),
            'status' => $p->status,
            'user' => [
                'id' => $p->user->id,
                'name' => $p->user->name,
                'avatar_url' => $p->user->avatar_url,
                'level' => $guide['level'],
                'points' => $guide['points'],
            ],
            'photos' => $p->photos->map(fn ($photo) => $this->photo($photo))->values(),
            'saved_by_me' => $savedByMe,
            'created_at' => $p->created_at,
        ];
    }

    /**
     * The owner's own list (/my/places): the list row plus what moderation said.
     *
     * @return array<string, mixed>
     */
    public function ownerListItem(Place $p): array
    {
        return [
            ...$this->publicListItem($p),
            'status' => $p->status,
            'rejection_reason' => $p->rejection_reason,
            'created_at' => $p->created_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function photo(PlacePhoto $photo): array
    {
        return [
            'id' => $photo->id,
            'thumb_url' => $photo->thumb_url,
            'display_url' => $photo->display_url,
            'sort' => $photo->sort,
        ];
    }

    /**
     * A visitor report in the agents' report queue, with its author (or a
     * placeholder once the account is gone) and the place it is filed on.
     *
     * @return array<string, mixed>
     */
    public function report(PlaceReport $r): array
    {
        return [
            'id' => $r->id,
            'reason' => $r->reason,
            'details' => $r->details,
            'status' => $r->status,
            'created_at' => $r->created_at?->toIso8601String(),
            'user' => [
                'id' => $r->user?->id,
                'name' => $r->user?->name ?? 'مستخدم محذوف',
            ],
            'place' => [
                'id' => $r->place?->id,
                'name' => $r->place?->name,
                'status' => $r->place?->status,
            ],
        ];
    }

    /**
     * The refreshed urls a photo mutation answers with, without the ordering.
     *
     * @return array<string, mixed>
     */
    public function photoUrls(PlacePhoto $photo): array
    {
        return [
            'id' => $photo->id,
            'thumb_url' => $photo->thumb_url,
            'display_url' => $photo->display_url,
        ];
    }

    /**
     * A photo on the public wall, with the place columns the grid joins in
     * (see PlaceDiscoveryController::photos()). They arrive as aliases, not as
     * a loaded relation. lat/lng ride along so the grid can fly to the place
     * without a second fetch.
     *
     * @return array<string, mixed>
     */
    public function photoWallItem(PlacePhoto $photo): array
    {
        return [
            'id' => $photo->id,
            'thumb_url' => $photo->thumb_url,
            'display_url' => $photo->display_url,
            'place' => [
                'id' => (int) $photo->place_id,
                'name' => $photo->place_name,
                'category' => $photo->place_category,
                'lat' => (float) $photo->place_lat,
                'lng' => (float) $photo->place_lng,
            ],
        ];
    }

    /**
     * A visitor-proposed edit to a published place, paired with the place's
     * current values so moderators see a before/after diff.
     *
     * @return array{id: int, place_id: int, status: string, proposed: array{name: string|null, category: string|null, description: string|null, lat: float|null, lng: float|null}, note: string|null, resolution_note: string|null, created_at: string|null, reviewed_at: string|null, user: array{id: int, name: string}|null, reviewer: array{id: int, name: string}|null, place: array{id: int, name: string, category: string, description: string, lat: float, lng: float, status: string}|null}
     */
    public function editSuggestion(PlaceEditSuggestion $s): array
    {
        return [
            'id' => $s->id,
            'place_id' => $s->place_id,
            'status' => $s->status,
            'proposed' => [
                'name' => $s->name,
                'category' => $s->category,
                'description' => $s->description,
                'lat' => $s->lat !== null ? (float) $s->lat : null,
                'lng' => $s->lng !== null ? (float) $s->lng : null,
            ],
            'note' => $s->note,
            'resolution_note' => $s->resolution_note,
            'created_at' => $s->created_at?->toIso8601String(),
            'reviewed_at' => $s->reviewed_at?->toIso8601String(),
            'user' => $s->user ? ['id' => $s->user->id, 'name' => $s->user->name] : null,
            'reviewer' => $s->reviewer ? ['id' => $s->reviewer->id, 'name' => $s->reviewer->name] : null,
            'place' => $s->place ? [
                'id' => $s->place->id,
                'name' => $s->place->name,
                'category' => $s->place->category,
                'description' => $s->place->description,
                'lat' => (float) $s->place->lat,
                'lng' => (float) $s->place->lng,
                'status' => $s->place->status,
            ] : null,
        ];
    }
}
